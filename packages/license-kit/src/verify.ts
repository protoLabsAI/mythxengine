/**
 * Universal verification — runs in Node (backend self-test, CI),
 * the Tauri webview (license activation in the desktop app), and
 * any other JS runtime. No filesystem, no network, no Tauri APIs.
 *
 * Pure function: `verifyLicense(token, publicKey) → LicensePayload`.
 * Throws `LicenseError` with a discriminated `code` on any failure.
 */

import * as ed25519 from "@noble/ed25519";
import { decode as cborDecode } from "cbor2";
import { LicenseError, type LicensePayload } from "./types.js";
import { decodeToken } from "./wire.js";

/**
 * Public key for license verification. Accepted in either:
 *
 * - Raw 32-byte Ed25519 key (`Uint8Array` of length 32).
 * - Hex string (64 chars).
 *
 * The desktop app embeds the public key at build time as a hex
 * constant (no runtime fetch, no patchable file). Tests pass the
 * raw bytes from a freshly-generated keypair.
 */
export type PublicKeyInput = Uint8Array | string;

/**
 * Verifies a license token end-to-end:
 *
 * 1. Decode the wire format.
 * 2. Verify the Ed25519 signature against `publicKey`.
 * 3. CBOR-decode the payload.
 * 4. Sanity-check required fields are present + correct type.
 *
 * Returns the typed payload on success. Throws `LicenseError` with
 * a stable `code` on any failure — caller pattern-matches on the
 * code rather than parsing message strings.
 *
 * Note: payment date / update window checks are NOT done here. This
 * function answers "is this token authentically signed and well-formed?"
 * Higher-level status (expired, etc.) is the caller's job.
 */
export async function verifyLicense(
  token: string,
  publicKey: PublicKeyInput
): Promise<LicensePayload> {
  const { payloadBytes, signature } = decodeToken(token);
  const pkBytes = normalizeKey(publicKey);

  let valid: boolean;
  try {
    valid = await ed25519.verifyAsync(signature, payloadBytes, pkBytes);
  } catch {
    // ed25519 throws on malformed key; treat as bad signature.
    throw new LicenseError("BAD_SIGNATURE", "ed25519 verify rejected the inputs");
  }
  if (!valid) {
    throw new LicenseError("BAD_SIGNATURE");
  }

  let raw: unknown;
  try {
    raw = cborDecode(payloadBytes);
  } catch {
    throw new LicenseError("BAD_PAYLOAD", "cbor decode failed");
  }

  return assertPayload(raw);
}

// ─── helpers ────────────────────────────────────────────────────────────────

function normalizeKey(key: PublicKeyInput): Uint8Array {
  if (key instanceof Uint8Array) {
    if (key.length !== 32) {
      throw new LicenseError("BAD_SIGNATURE", `public key must be 32 bytes, got ${key.length}`);
    }
    return key;
  }
  if (typeof key === "string") {
    if (!/^[0-9a-fA-F]{64}$/.test(key)) {
      throw new LicenseError("BAD_SIGNATURE", "public key string must be 64 hex chars");
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) {
      out[i] = parseInt(key.substring(i * 2, i * 2 + 2), 16);
    }
    return out;
  }
  throw new LicenseError("BAD_SIGNATURE", "public key must be Uint8Array or hex string");
}

function assertPayload(raw: unknown): LicensePayload {
  if (typeof raw !== "object" || raw === null) {
    throw new LicenseError("BAD_PAYLOAD", "payload is not an object");
  }
  const r = raw as Record<string, unknown>;
  for (const field of ["id", "cust", "iat", "tier", "updates_until", "ck"] as const) {
    if (typeof r[field] !== "string") {
      throw new LicenseError("BAD_PAYLOAD", `field "${field}" missing or not a string`);
    }
  }
  if (r.tier !== "lifetime") {
    throw new LicenseError("BAD_PAYLOAD", `unknown tier: ${String(r.tier)}`);
  }
  // iat + updates_until must parse as real dates — otherwise downstream
  // `new Date(updates_until).getTime()` becomes NaN, and the expired
  // comparison silently evaluates to false (NaN > x is always false),
  // which would treat any malformed-date token as "still under updates."
  for (const field of ["iat", "updates_until"] as const) {
    if (Number.isNaN(Date.parse(r[field] as string))) {
      throw new LicenseError("BAD_PAYLOAD", `field "${field}" is not a parseable date`);
    }
  }
  return {
    id: r.id as string,
    cust: r.cust as string,
    iat: r.iat as string,
    tier: "lifetime",
    updates_until: r.updates_until as string,
    ck: r.ck as string,
  };
}
