/**
 * Round-trip + adversarial tests for the license sign/verify flow.
 * No mocks — real Ed25519, real CBOR, end-to-end.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { generateKeypair, signLicense } from "./sign.js";
import { verifyLicense } from "./verify.js";
import { LicenseError, type LicensePayload } from "./types.js";

const examplePayload = (overrides: Partial<LicensePayload> = {}): LicensePayload => ({
  id: "01900000-0000-7000-8000-000000000001",
  cust: "cus_test_001",
  iat: "2026-05-03T12:00:00.000Z",
  tier: "lifetime",
  updates_until: "2027-05-03T12:00:00.000Z",
  ck: "cs_test_a1b2c3",
  ...overrides,
});

let privateKey: string;
let publicKey: string;

beforeAll(async () => {
  ({ privateKey, publicKey } = await generateKeypair());
});

describe("round-trip", () => {
  it("verifies a freshly-signed token", async () => {
    const payload = examplePayload();
    const token = await signLicense(payload, privateKey);
    const decoded = await verifyLicense(token, publicKey);
    expect(decoded).toEqual(payload);
  });

  it("sign/verify is deterministic — same payload + key → same token", async () => {
    const payload = examplePayload();
    const a = await signLicense(payload, privateKey);
    const b = await signLicense(payload, privateKey);
    expect(a).toBe(b);
  });

  it("accepts the public key as raw bytes too", async () => {
    const payload = examplePayload();
    const token = await signLicense(payload, privateKey);
    const pkBytes = new Uint8Array(publicKey.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
    const decoded = await verifyLicense(token, pkBytes);
    expect(decoded).toEqual(payload);
  });

  it("token format is v1.<base64url>.<base64url>", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    expect(token).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it("token stays compact (~250 bytes for typical payload)", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    // Real tokens with the example payload land at ~230-260 chars; the
    // 350 ceiling catches accidental bloat (e.g. JSON instead of CBOR).
    expect(token.length).toBeLessThan(350);
  });
});

describe("rejection cases", () => {
  it("rejects an empty token", async () => {
    await expectLicenseError(verifyLicense("", publicKey), "MALFORMED");
  });

  it("rejects a token with the wrong number of segments", async () => {
    await expectLicenseError(verifyLicense("v1.foo", publicKey), "MALFORMED");
    await expectLicenseError(verifyLicense("v1.foo.bar.baz", publicKey), "MALFORMED");
  });

  it("rejects an unknown version prefix", async () => {
    await expectLicenseError(verifyLicense("v2.foo.bar", publicKey), "UNSUPPORTED_VERSION");
    await expectLicenseError(verifyLicense("vX.foo.bar", publicKey), "UNSUPPORTED_VERSION");
  });

  it("rejects empty payload or signature segments", async () => {
    await expectLicenseError(verifyLicense("v1..sig", publicKey), "MALFORMED");
    await expectLicenseError(verifyLicense("v1.payload.", publicKey), "MALFORMED");
  });

  it("rejects a signature of the wrong length", async () => {
    // Valid v1 prefix + valid b64url segments but the sig bytes are too short.
    const payload = "AQID"; // raw 0x01 0x02 0x03 — not valid CBOR but we never reach decode
    const shortSig = "AQID"; // 3 bytes, not 64
    await expectLicenseError(verifyLicense(`v1.${payload}.${shortSig}`, publicKey), "MALFORMED");
  });

  it("rejects a signature signed by a different key", async () => {
    const { privateKey: otherSk } = await generateKeypair();
    const token = await signLicense(examplePayload(), otherSk);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_SIGNATURE");
  });

  it("rejects a token whose payload was tampered after signing", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    const [v, payloadB64, sig] = token.split(".");
    // Mutate a base64url char near the START so the change definitely
    // lands on a meaningful byte. Trailing-char tweaks can hit non-
    // significant bits in some payload-length classes, which would let
    // verify pass on a "tampered" string and falsely green this test.
    const tampered = `${v}.${swapBase64UrlChar(payloadB64, 4)}.${sig}`;
    await expectLicenseError(verifyLicense(tampered, publicKey), "BAD_SIGNATURE");
  });

  it("rejects a public key of the wrong length", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    await expectLicenseError(verifyLicense(token, new Uint8Array(16)), "BAD_SIGNATURE");
  });

  it("rejects a public key string that isn't 64 hex chars", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    await expectLicenseError(verifyLicense(token, "not-hex"), "BAD_SIGNATURE");
    await expectLicenseError(verifyLicense(token, "abcd"), "BAD_SIGNATURE");
  });
});

describe("payload validation", () => {
  it("rejects a payload missing a required field", async () => {
    // Sign a payload missing `cust` (cast away the type-check).
    const bad = { ...examplePayload() } as Partial<LicensePayload>;
    delete bad.cust;
    const token = await signLicense(bad as LicensePayload, privateKey);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_PAYLOAD");
  });

  it("rejects a payload with an unknown tier", async () => {
    const bad = examplePayload({ tier: "enterprise" as never });
    const token = await signLicense(bad, privateKey);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_PAYLOAD");
  });

  it("rejects a payload where a required field is the wrong type", async () => {
    // Sign a payload where `iat` is a number, not a string.
    const bad = { ...examplePayload(), iat: 12345 } as unknown as LicensePayload;
    const token = await signLicense(bad, privateKey);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_PAYLOAD");
  });

  it("rejects a payload whose iat is not a parseable date", async () => {
    const bad = examplePayload({ iat: "not-a-date" });
    const token = await signLicense(bad, privateKey);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_PAYLOAD");
  });

  it("rejects a payload whose updates_until is not a parseable date", async () => {
    const bad = examplePayload({ updates_until: "tomorrow-ish" });
    const token = await signLicense(bad, privateKey);
    await expectLicenseError(verifyLicense(token, publicKey), "BAD_PAYLOAD");
  });
});

// ─── helpers ────────────────────────────────────────────────────────────────

async function expectLicenseError(
  promise: Promise<unknown> | unknown,
  expectedCode: LicenseError["code"]
): Promise<void> {
  try {
    await promise;
    throw new Error(`expected LicenseError(${expectedCode}), got success`);
  } catch (err) {
    if (!(err instanceof LicenseError)) {
      throw new Error(
        `expected LicenseError(${expectedCode}), got ${(err as Error).constructor.name}: ${
          (err as Error).message
        }`
      );
    }
    expect(err.code).toBe(expectedCode);
  }
}

/**
 * Swap a single base64url char at `index` to a different valid one,
 * guaranteeing the resulting bytes differ. Picking a position near
 * the start of the string ensures the change lands on a meaningful
 * byte rather than non-significant trailing bits.
 */
function swapBase64UrlChar(s: string, index: number): string {
  const c = s[index];
  const replacement = c === "A" ? "B" : "A";
  return s.slice(0, index) + replacement + s.slice(index + 1);
}
