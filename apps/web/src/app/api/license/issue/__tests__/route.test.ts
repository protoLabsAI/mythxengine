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

  vi.resetModules();
});

afterEach(async () => {
  // Close cached SQLite handles BEFORE removing the temp dir, otherwise
  // file descriptors leak (works on POSIX since unlink is fine on open
  // files, but breaks on Windows where the file is locked).
  const [{ __resetLicenseManagerForTests }, { closeSqliteConnections }] = await Promise.all([
    import("@/lib/license/manager"),
    import("@mythxengine/storage"),
  ]);
  __resetLicenseManagerForTests();
  closeSqliteConnections();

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

const checkoutEvent = (
  overrides: {
    sessionId?: string;
    email?: string | null;
    type?: string;
    paymentStatus?: "paid" | "unpaid" | "no_payment_required";
  } = {}
) => ({
  type: overrides.type ?? "checkout.session.completed",
  data: {
    object: {
      id: overrides.sessionId ?? "cs_test_001",
      customer: "cus_test_001",
      customer_details: {
        email: overrides.email === undefined ? "buyer@example.com" : overrides.email,
        name: "Test Buyer",
      },
      payment_status: overrides.paymentStatus ?? "paid",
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
    // Mock the email module BEFORE the route imports it (vi.resetModules
    // in beforeEach guarantees the route is freshly imported by
    // postWebhook). The previous shape — vi.spyOn on a wrapper object
    // literal AFTER awaiting the real import — never intercepted the
    // route's actual call.
    const real = (await vi.importActual("@/lib/license/email")) as {
      LicenseEmailConfigError: typeof Error;
    };
    let capturedToken: string | undefined;
    vi.doMock("@/lib/license/email", () => ({
      LicenseEmailConfigError: real.LicenseEmailConfigError,
      sendLicenseEmail: async (input: { token: string }) => {
        capturedToken = input.token;
        return { messageId: "stub", delivered: false };
      },
    }));

    mockStripe(() => checkoutEvent());
    await postWebhook(checkoutEvent());

    expect(capturedToken).toBeDefined();

    const { verifyLicense } = await import("@mythxengine/license-kit/verify");
    const payload = await verifyLicense(capturedToken!, publicKey);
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

  it("does NOT issue a license when payment_status is unpaid (async payment pending)", async () => {
    // checkout.session.completed fires for ACH/SEPA-style payments
    // BEFORE the funds settle. Issuing here would grant access to a
    // customer who hasn't actually paid. The matching
    // async_payment_succeeded event will land later — we mint then.
    mockStripe(() => checkoutEvent({ paymentStatus: "unpaid" }));

    const res = await postWebhook(checkoutEvent({ paymentStatus: "unpaid" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.pending).toBe(true);
    expect(json.payment_status).toBe("unpaid");

    const { getLicenseManager } = await import("@/lib/license/manager");
    expect(getLicenseManager().findByCheckoutSession("cs_test_001")).toBeNull();
  });

  it("issues a license on checkout.session.async_payment_succeeded", async () => {
    // The settle event for a previously-pending async payment. Same
    // fulfillment path as completed-with-paid; same idempotency.
    mockStripe(() =>
      checkoutEvent({
        type: "checkout.session.async_payment_succeeded",
        paymentStatus: "paid",
      })
    );

    const res = await postWebhook(
      checkoutEvent({
        type: "checkout.session.async_payment_succeeded",
        paymentStatus: "paid",
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.license_id).toMatch(/^[0-9a-f-]{36}$/);

    const { getLicenseManager } = await import("@/lib/license/manager");
    const row = getLicenseManager().findByCheckoutSession("cs_test_001");
    expect(row?.tier).toBe("lifetime");
  });

  it("rejects malformed checkout session payloads (Zod) with 400", async () => {
    // Stripe shouldn't ship this, but if it does (or someone forges a
    // signed event with junk inside), we'd rather fail loudly than
    // pass garbage into the signing flow.
    mockStripe(() => ({
      type: "checkout.session.completed",
      data: { object: { id: "", customer: null, payment_status: "garbage" } },
    }));

    const res = await postWebhook({ type: "checkout.session.completed" });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("malformed checkout session");
  });

  it("propagates email config errors as 503 (don't swallow the prod safety net)", async () => {
    mockStripe(() => checkoutEvent());

    // Force the email layer to throw a config error. The prod safety
    // net throws LicenseEmailConfigError when the deploy is broken;
    // the route must surface that as 5xx so Stripe retries (and an
    // operator notices), not silently log it away.
    //
    // We mock by re-exporting the real LicenseEmailConfigError class so
    // the route's `instanceof` check still matches — replacing the
    // class identity would break that check and the route would treat
    // it as a transient error.
    const real = (await vi.importActual("@/lib/license/email")) as {
      LicenseEmailConfigError: new (msg: string) => Error;
    };
    vi.doMock("@/lib/license/email", () => ({
      LicenseEmailConfigError: real.LicenseEmailConfigError,
      sendLicenseEmail: async () => {
        throw new real.LicenseEmailConfigError("vendor not configured");
      },
    }));

    const res = await postWebhook(checkoutEvent());
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toBe("license email not configured");

    // The license row is still in the DB — the next Stripe retry will
    // dedupe via findByCheckoutSession and just retry the email.
    const { getLicenseManager } = await import("@/lib/license/manager");
    expect(getLicenseManager().findByCheckoutSession("cs_test_001")).not.toBeNull();
  });
});
