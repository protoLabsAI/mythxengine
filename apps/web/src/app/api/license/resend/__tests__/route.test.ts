/**
 * Integration tests for the license resend endpoint.
 *
 * Covers:
 *   - Valid email with active license → token regenerated + emailed,
 *     200 with ok:true
 *   - Unknown email → 200 ok:true (anti-enumeration; no leak)
 *   - Revoked-only license → 200 ok:true (skipped, log only)
 *   - Malformed body / missing email → 400
 *   - Rate limiting per IP
 *   - Token-drift sanity check (last8 mismatch → 500)
 *   - Email config error → 503
 *
 * Real signing (kit + same fixture key as /issue tests). Real SQLite
 * (in-memory). Email mocked via vi.doMock BEFORE the route imports.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

let tmpDir: string;
let dbPath: string;
let publicKey: string;
let privateKey: string;

beforeEach(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), "mythx-license-resend-test-"));
  dbPath = join(tmpDir, "test.db");

  const { generateKeypair } = await import("@mythxengine/license-kit/sign");
  const kp = await generateKeypair();
  publicKey = kp.publicKey;
  privateKey = kp.privateKey;

  vi.stubEnv("MYTHX_DB_PATH", dbPath);
  vi.stubEnv("RPG_MCP_DATA_DIR", tmpDir);
  vi.stubEnv("LICENSE_SIGNING_PRIVATE_KEY", privateKey);

  vi.resetModules();
});

afterEach(async () => {
  const [{ __resetLicenseManagerForTests }, { closeSqliteConnections }] = await Promise.all([
    import("@/lib/license/manager"),
    import("@mythxengine/storage"),
  ]);
  __resetLicenseManagerForTests();
  closeSqliteConnections();

  // Reset the route's rate-limit bucket too so back-to-back tests
  // from the same IP don't trip each other.
  try {
    const { __resetResendRateLimitForTests } = await import("../_rate-limit.js");
    __resetResendRateLimitForTests();
  } catch {
    // Module not imported yet (first failure case). Fine.
  }

  rmSync(tmpDir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function postResend(
  body: unknown,
  opts: { ip?: string } = {}
): Promise<{ res: Response; capturedEmail?: { to: string; token: string } }> {
  const captureRef: { current: { to: string; token: string } | undefined } = { current: undefined };

  // Mock the email module BEFORE the route imports it.
  const real = (await vi.importActual("@/lib/license/email")) as {
    LicenseEmailConfigError: typeof Error;
  };
  vi.doMock("@/lib/license/email", () => ({
    LicenseEmailConfigError: real.LicenseEmailConfigError,
    sendLicenseEmail: async (input: { to: string; token: string }) => {
      captureRef.current = { to: input.to, token: input.token };
      return { messageId: "stub", delivered: false };
    },
  }));

  const { POST } = await import("../route.js");
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.ip) headers["x-forwarded-for"] = opts.ip;
  const req = new Request("http://localhost/api/license/resend", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await POST(req as never);
  return { res, capturedEmail: captureRef.current };
}

async function seedLicense(opts: {
  email: string;
  revoked?: boolean;
  issuedAt?: string;
  updatesUntil?: string;
}): Promise<{ id: string; tokenLast8: string }> {
  const { signLicense } = await import("@mythxengine/license-kit/sign");
  const { getLicenseManager } = await import("@/lib/license/manager");

  const id = crypto.randomUUID();
  const issuedAt = opts.issuedAt ?? new Date().toISOString();
  const updatesUntil = opts.updatesUntil ?? "2027-05-04T12:00:00.000Z";
  const checkoutSessionId = `cs_${id.slice(0, 8)}`;

  const token = await signLicense(
    {
      id,
      cust: "cus_resend_test",
      iat: issuedAt,
      tier: "lifetime",
      updates_until: updatesUntil,
      ck: checkoutSessionId,
    },
    privateKey
  );

  const mgr = getLicenseManager();
  mgr.create({
    id,
    stripeCustomerId: "cus_resend_test",
    checkoutSessionId,
    email: opts.email,
    tier: "lifetime",
    issuedAt,
    updatesUntil,
    tokenLast8: token.slice(-8),
  });

  if (opts.revoked) {
    mgr.revoke(id, new Date().toISOString());
  }

  return { id, tokenLast8: token.slice(-8) };
}

// ─── tests ──────────────────────────────────────────────────────────────────

describe("POST /api/license/resend", () => {
  it("re-mints + emails the original token for a known active license", async () => {
    const { id, tokenLast8 } = await seedLicense({ email: "buyer@example.com" });

    const { res, capturedEmail } = await postResend({ email: "buyer@example.com" });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);

    // Email was sent and the regenerated token verifies + matches the
    // original by last8 (the deterministic-rederivation contract).
    expect(capturedEmail).toBeDefined();
    expect(capturedEmail!.to).toBe("buyer@example.com");
    expect(capturedEmail!.token.slice(-8)).toBe(tokenLast8);

    const { verifyLicense } = await import("@mythxengine/license-kit/verify");
    const payload = await verifyLicense(capturedEmail!.token, publicKey);
    expect(payload.id).toBe(id);
    expect(payload.tier).toBe("lifetime");
  });

  it("returns 200 ok:true for an unknown email (anti-enumeration; no email sent)", async () => {
    const { res, capturedEmail } = await postResend({ email: "nobody@example.com" });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(capturedEmail).toBeUndefined();
  });

  it("returns 200 ok:true for a revoked-only license (skipped, no email)", async () => {
    await seedLicense({ email: "revoked@example.com", revoked: true });

    const { res, capturedEmail } = await postResend({ email: "revoked@example.com" });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(capturedEmail).toBeUndefined();
  });

  it("picks the most-recent active license when the customer has multiple", async () => {
    // Earlier license, then a renewal. Resend should pick the renewal.
    await seedLicense({
      email: "loyal@example.com",
      issuedAt: "2025-01-01T00:00:00.000Z",
      updatesUntil: "2026-01-01T00:00:00.000Z",
    });
    const renewal = await seedLicense({
      email: "loyal@example.com",
      issuedAt: "2026-01-01T00:00:00.000Z",
      updatesUntil: "2027-01-01T00:00:00.000Z",
    });

    const { res, capturedEmail } = await postResend({ email: "loyal@example.com" });

    expect(res.status).toBe(200);
    expect(capturedEmail!.token.slice(-8)).toBe(renewal.tokenLast8);
  });

  it("matches case-insensitively (LicenseManager uses COLLATE NOCASE)", async () => {
    await seedLicense({ email: "Mixed@Example.COM" });

    const { res, capturedEmail } = await postResend({ email: "mixed@example.com" });

    expect(res.status).toBe(200);
    expect(capturedEmail).toBeDefined();
  });

  it("returns 400 for a malformed JSON body", async () => {
    const { res } = await postResend("{not json");
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_json");
  });

  it("returns 400 for a missing/invalid email field", async () => {
    const { res } = await postResend({ email: "not-an-email" });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_request");
  });

  it("rate-limits per IP after 5 requests in the window", async () => {
    // Use a fixed IP so all 6 share a bucket. Email lookup misses on
    // each — no licenses seeded — but rate limit still increments.
    const ip = "1.2.3.4";
    for (let i = 0; i < 5; i++) {
      const { res } = await postResend({ email: "drive-by@example.com" }, { ip });
      expect(res.status).toBe(200);
    }
    const { res: sixth } = await postResend({ email: "drive-by@example.com" }, { ip });
    expect(sixth.status).toBe(429);
    const json = await sixth.json();
    expect(json.error).toBe("rate_limited");
  });

  it("does not pin rate limits across distinct IPs", async () => {
    const a = "10.0.0.1";
    const b = "10.0.0.2";
    for (let i = 0; i < 5; i++) {
      await postResend({ email: "x@example.com" }, { ip: a });
    }
    // a is now over its limit; b should be unaffected.
    const { res } = await postResend({ email: "x@example.com" }, { ip: b });
    expect(res.status).toBe(200);
  });

  it("returns 200 ok:true (NOT 503) when the email layer raises a config error", async () => {
    // Anti-enumeration contract: returning 503 here while returning
    // 200 for unknown emails would let a caller distinguish real
    // customers from non-customers just by comparing status codes.
    // The operator notices via the loud console.error; the public
    // caller sees the same shape regardless of whether we found them.
    await seedLicense({ email: "buyer@example.com" });

    const real = (await vi.importActual("@/lib/license/email")) as {
      LicenseEmailConfigError: typeof Error;
    };
    vi.doMock("@/lib/license/email", () => ({
      LicenseEmailConfigError: real.LicenseEmailConfigError,
      sendLicenseEmail: async () => {
        throw new real.LicenseEmailConfigError("vendor not configured");
      },
    }));
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { POST } = await import("../route.js");
    const req = new Request("http://localhost/api/license/resend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "buyer@example.com" }),
    });
    const res = await POST(req as never);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true });
  });

  it("returns 200 ok:true (NOT 5xx) when sign fails — no enumeration via error code", async () => {
    await seedLicense({ email: "buyer@example.com" });

    // Force the signing path to throw by clearing the env between
    // seed (which used the real key) and the resend call. Reset the
    // sign-cache too so the next call re-reads the env.
    vi.stubEnv("LICENSE_SIGNING_PRIVATE_KEY", "");
    const { __resetSigningKeyCacheForTests } = await import("@/lib/license/sign");
    __resetSigningKeyCacheForTests();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { res, capturedEmail } = await postResend({ email: "buyer@example.com" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true });
    expect(capturedEmail).toBeUndefined(); // sign failed before email
  });

  it("returns 200 ok:true (NOT 500) on token-drift; no email sent", async () => {
    // Token-drift sanity check: if regenerated token's last8 doesn't
    // match the audit row (rotated key, payload schema changed, CBOR
    // canonicalization bug), refuse to send AND return the same
    // anti-enumeration shape.
    //
    // We force drift by mutating the row's tokenLast8 after seeding,
    // so when /resend re-signs against the same payload, the
    // last8 comparison will mismatch.
    await seedLicense({ email: "buyer@example.com" });

    const { createDatabase } = await import("@mythxengine/storage");
    const db = createDatabase(dbPath);
    db.prepare("UPDATE licenses SET token_last8 = ? WHERE email = ?").run(
      "WRONG888",
      "buyer@example.com"
    );
    db.close();

    // Reset the manager cache so the next handler call reopens the DB
    // and sees the mutated row.
    const { __resetLicenseManagerForTests } = await import("@/lib/license/manager");
    __resetLicenseManagerForTests();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { res, capturedEmail } = await postResend({ email: "buyer@example.com" });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toEqual({ ok: true });
    expect(capturedEmail).toBeUndefined();
  });
});
