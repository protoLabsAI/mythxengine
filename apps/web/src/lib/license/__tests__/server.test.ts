/**
 * Tests for the server-side license gate primitive.
 *
 * Real signing + verify (via the kit). No HTTP transport — exercises
 * `requireLicense` directly with constructed `NextRequest` objects.
 *
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { NextRequest } from "next/server";
import type { LicensePayload } from "@mythxengine/license-kit";
import { generateKeypair, signLicense } from "@mythxengine/license-kit/sign";
import {
  requireLicense,
  __resetServerGateCacheForTests,
  type LicenseGateResult,
  type LicenseGatePass,
} from "../server";

// Shape discriminator — Response prototype matching is unreliable
// across Next.js test environments, so distinguish by the `payload`
// field (only present on the success path).
function isPass(r: LicenseGateResult): r is LicenseGatePass {
  return (
    typeof (r as LicenseGatePass).payload === "object" && (r as LicenseGatePass).payload !== null
  );
}

let publicKey: string;
let privateKey: string;

beforeEach(async () => {
  ({ publicKey, privateKey } = await generateKeypair());
  vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", publicKey);
  __resetServerGateCacheForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  __resetServerGateCacheForTests();
});

const examplePayload = (overrides: Partial<LicensePayload> = {}): LicensePayload => ({
  id: "01900000-0000-7000-8000-000000000001",
  cust: "cus_server_gate_test",
  iat: "2026-05-04T12:00:00.000Z",
  tier: "lifetime",
  updates_until: "2027-05-04T12:00:00.000Z",
  ck: "cs_server_gate_test",
  ...overrides,
});

function makeReq(headers: Record<string, string> = {}): NextRequest {
  return new Request("http://localhost/api/whatever", {
    method: "POST",
    headers,
  }) as unknown as NextRequest;
}

describe("requireLicense", () => {
  it("returns the verified payload for a valid header", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    const req = makeReq({ "x-mythx-license": token });

    const result = await requireLicense(req, "generate_new_world");

    // Pass shape — payload + gate echoed back.
    expect(isPass(result)).toBe(true);
    if (!isPass(result)) return; // narrow for TS
    expect(result.payload.id).toBe(examplePayload().id);
    expect(result.payload.tier).toBe("lifetime");
    expect(result.gate).toBe("generate_new_world");
  });

  it("returns 402 with the gate name when the header is missing", async () => {
    const result = await requireLicense(makeReq(), "image_generation");

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(402);
    const body = await result.json();
    expect(body.error).toBe("payment_required");
    expect(body.gate).toBe("image_generation");
    expect(body.reason).toBe("missing_license");
    // Upgrade hint surfaces both pricing URL + activation URL scheme
    // so the client can decide which to use.
    expect(body.upgrade.url).toContain("mythxengine.com/pricing");
    expect(body.upgrade.scheme).toBe("mythxengine://activate");
  });

  it("returns 402 with reason='bad_signature' for a tampered token", async () => {
    const token = await signLicense(examplePayload(), privateKey);
    // Flip a byte near the front of the payload section so the sig
    // no longer matches. The kit's tamper test does the same.
    const idx = token.indexOf(".") + 4;
    const tampered = token.slice(0, idx) + flipChar(token[idx]) + token.slice(idx + 1);

    const result = await requireLicense(
      makeReq({ "x-mythx-license": tampered }),
      "generate_new_world"
    );

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(402);
    const body = await result.json();
    expect(body.reason).toBe("bad_signature");
  });

  it("returns 402 with reason='malformed' for nonsense in the header", async () => {
    const result = await requireLicense(
      makeReq({ "x-mythx-license": "not-a-real-token" }),
      "generate_new_world"
    );

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(402);
    const body = await result.json();
    expect(body.reason).toBe("malformed");
  });

  it("returns 402 with reason='unsupported_version' for a future version token", async () => {
    // Construct a v2 wire-format token to exercise the version guard.
    // The kit only knows about v1, so this comes back as
    // UNSUPPORTED_VERSION rather than BAD_SIGNATURE.
    const result = await requireLicense(
      makeReq({ "x-mythx-license": "v9.aGVsbG8.aGVsbG8" }),
      "generate_new_world"
    );

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(402);
    const body = await result.json();
    expect(body.reason).toBe("unsupported_version");
  });

  it("returns 503 when the public key env is unset (fail closed)", async () => {
    vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", "");
    __resetServerGateCacheForTests();

    const token = await signLicense(examplePayload(), privateKey);
    const result = await requireLicense(
      makeReq({ "x-mythx-license": token }),
      "generate_new_world"
    );

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(503);
    const body = await result.json();
    expect(body.error).toBe("license_verifier_unavailable");
  });

  it("returns 503 when the public key env is malformed", async () => {
    vi.stubEnv("NEXT_PUBLIC_LICENSE_PUBLIC_KEY", "not-hex-not-64-chars");
    __resetServerGateCacheForTests();
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const token = await signLicense(examplePayload(), privateKey);
    const result = await requireLicense(
      makeReq({ "x-mythx-license": token }),
      "generate_new_world"
    );

    expect(isPass(result)).toBe(false);
    if (isPass(result)) return;
    expect(result.status).toBe(503);
  });

  it("trims whitespace from the header value", async () => {
    // Some HTTP intermediaries normalize header values with leading
    // or trailing whitespace — make sure that doesn't break verify.
    const token = await signLicense(examplePayload(), privateKey);
    const req = makeReq({ "x-mythx-license": `  ${token}\n` });

    const result = await requireLicense(req, "generate_new_world");

    expect(isPass(result)).toBe(true);
  });
});

// Bit-flip a character so the resulting token has a meaningfully
// different payload. Picks a different char at the same index.
function flipChar(c: string): string {
  return c === "a" ? "b" : "a";
}
