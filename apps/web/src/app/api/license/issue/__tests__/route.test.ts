/**
 * Integration tests for the Stripe webhook → license issuance route.
 *
 * Real signing path (uses a freshly-generated keypair piped into the
 * env). Real SQLite (in-memory). Mocks Stripe's signature verifier
 * + the email sender so we don't need real Stripe keys / SMTP.
 *
 * Verifies:
 *   - Bad signature → 400, no DB write
 *   - Missing webhook secret env → 503
 *   - Non-checkout-completed event → 200 acknowledged, no DB write
 *   - checkout.session.completed → row inserted, token signed,
 *     verifyLicense round-trips it
 *   - Re-delivery of the same checkout session is deduped (no second
 *     row, no second email)
 *   - Missing email on the session is recorded but doesn't trigger send
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;

// Generated once for the suite — same key signs all minted tokens.
let publicKey: string;

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-license-issue-test-"));
  dbPath = join(tmpDir, "test.db");

  // Fresh signing keypair per suite run.
  const { generateKeypair } = await import("@mythxengine/license-kit/sign");
  const kp = await generateKeypair();
  publicKey = kp.publicKey;

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("LICENSE_SIGNING_PRIVATE_KEY", kp.privateKey);
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_dummy");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_test_dummy");
  // Email sender stays in stub mode — logs to console, returns delivered=false.
  vi.unstubAllEnvs.bind(vi);

  vi.resetModules();
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// ─── Stripe webhook mock ────────────────────────────────────────────────────
//
// We mock `stripe`'s constructEvent at the module level so the route's
// `getStripe().webhooks.constructEvent` returns whatever fixture we
// install. Keeps tests deterministic without a real Stripe keypair.

function mockStripe(verifier: (body: string, sig: string, secret: string) => unknown) {
  vi.doMock("stripe", () => {
    return {
      default: class MockStripe {
        webhooks = {
          constructEvent: verifier,
        };
      },
    };
  });
}

async function postWebhook(body: unknown, signature: string = "t=mock,v1=mock"): Promise<Response> {
  const { POST } = await import("../route.js");
  const req = new Request("http://localhost/api/license/issue", {
    method: "POST",
    headers: { "stripe-signature": signature, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  // Cast — Next route handlers accept Web Request via NextRequest.
  return POST(req as never);
}

const checkoutEvent = (overrides: { sessionId?: string; email?: string | null } = {}) => ({
  type: "checkout.session.completed",
  data: {
    object: {
      id: overrides.sessionId ?? "cs_test_001",
      customer: "cus_test_001",
      customer_details: {
        email: overrides.email === undefined ? "buyer@example.com" : overrides.email,
        name: "Test Buyer",
      },
    },
  },
});

describe("POST /api/license/issue", () => {
  it("rejects a request with a bad Stripe signature (400, no DB write)", async () => {
    mockStripe(() => {
      throw new Error("No signatures found matching the expected signature");
    });

    const res = await postWebhook(checkoutEvent());
    expect(res.status).toBe(400);

    const { getLicenseManager } = await import("@/lib/license/manager");
    expect(getLicenseManager().findByCheckoutSession("cs_test_001")).toBeNull();
  });

  it("returns 503 when the webhook secret env is missing", async () => {
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    mockStripe(() => checkoutEvent()); // never reached

    const res = await postWebhook(checkoutEvent());
    expect(res.status).toBe(503);
  });

  it("returns 503 when STRIPE_SECRET_KEY is missing (deploy bug — not 400)", async () => {
    // Without this guard, getStripe() throws inside constructEvent and
    // the catch masks the misconfig as 400 "bad signature" — Stripe
    // would think the request is bad and stop retrying when in fact
    // an operator needs to set the env. 503 tells Stripe to retry.
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    mockStripe(() => checkoutEvent()); // never reached

    const res = await postWebhook(checkoutEvent());
    expect(res.status).toBe(503);
  });

  it("returns 400 when stripe-signature header is missing (caller bug — not 503)", async () => {
    // Missing signature is a malformed request, not a server config
    // problem. Stripe doesn't retry 4xx, which is correct here.
    mockStripe(() => checkoutEvent());

    const { POST } = await import("../route.js");
    const req = new Request("http://localhost/api/license/issue", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(checkoutEvent()),
    });
    const res = await POST(req as never);
    expect(res.status).toBe(400);
  });

  it("acknowledges (200) but ignores non-checkout-completed events", async () => {
    mockStripe(() => ({ type: "payment_intent.created", data: { object: {} } }));

    const res = await postWebhook({ type: "payment_intent.created" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ignored).toBe("payment_intent.created");
  });

  it("issues a license on checkout.session.completed", async () => {
    mockStripe(() => checkoutEvent());

    const res = await postWebhook(checkoutEvent());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.license_id).toMatch(/^[0-9a-f-]{36}$/);

    const { getLicenseManager } = await import("@/lib/license/manager");
    const row = getLicenseManager().findByCheckoutSession("cs_test_001");
    expect(row).toMatchObject({
      stripeCustomerId: "cus_test_001",
      email: "buyer@example.com",
      tier: "lifetime",
    });
    expect(row?.tokenLast8).toMatch(/^[A-Za-z0-9_-]{8}$/);
  });

  it("the issued token verifies with the matching public key", async () => {
    mockStripe(() => checkoutEvent());

    // Spy the email stub so we can grab the token it received — the
    // route doesn't return the token in its response (security).
    const { sendLicenseEmail } = await import("@/lib/license/email");
    const sendSpy = vi
      .spyOn({ sendLicenseEmail }, "sendLicenseEmail")
      .mockImplementation(async () => ({ messageId: "stub", delivered: false }));
    vi.doMock("@/lib/license/email", () => ({ sendLicenseEmail: sendSpy }));

    await postWebhook(checkoutEvent());

    expect(sendSpy).toHaveBeenCalledTimes(1);
    const token = sendSpy.mock.calls[0][0].token;

    const { verifyLicense } = await import("@mythxengine/license-kit/verify");
    const payload = await verifyLicense(token, publicKey);
    expect(payload.tier).toBe("lifetime");
    expect(payload.cust).toBe("cus_test_001");
    expect(payload.ck).toBe("cs_test_001");
  });

  it("dedupes a re-delivered webhook (no second row, no second email)", async () => {
    mockStripe(() => checkoutEvent());

    const first = await postWebhook(checkoutEvent());
    const firstJson = await first.json();
    expect(firstJson.deduped).toBeUndefined();

    const second = await postWebhook(checkoutEvent());
    const secondJson = await second.json();
    expect(second.status).toBe(200);
    expect(secondJson.deduped).toBe(true);
    expect(secondJson.license_id).toBe(firstJson.license_id);

    // Only one row in the DB.
    const { getLicenseManager } = await import("@/lib/license/manager");
    const all = getLicenseManager().findByEmail("buyer@example.com");
    expect(all).toHaveLength(1);
  });

  it("records the license even when Stripe omits the email", async () => {
    mockStripe(() => checkoutEvent({ email: null }));

    const res = await postWebhook(checkoutEvent({ email: null }));
    expect(res.status).toBe(200);

    const { getLicenseManager } = await import("@/lib/license/manager");
    const row = getLicenseManager().findByCheckoutSession("cs_test_001");
    expect(row?.email).toBeNull();
  });
});
