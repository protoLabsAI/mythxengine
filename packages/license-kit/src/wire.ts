/**
 * Wire-format helpers for the `v1.<payload>.<sig>` license token.
 *
 * Pulled out so verify + sign can share the format logic without
 * one importing the other (sign is Node-only via @noble/ed25519's
 * sync API needing crypto.getRandomValues; verify is universal).
 */

import { LicenseError } from "./types.js";

export const TOKEN_VERSION = "v1" as const;

/**
 * Splits a token into its raw bytes for verification.
 *
 * Returns the canonical CBOR-encoded payload bytes (the bytes
 * actually signed) plus the signature bytes — NOT the decoded
 * payload object. Decoding to the payload object happens after
 * the signature check so a malformed payload can't reach CBOR
 * decode unless the signature is valid first.
 */
export function decodeToken(token: string): {
  payloadBytes: Uint8Array;
  signature: Uint8Array;
} {
  if (typeof token !== "string" || token.length === 0) {
    throw new LicenseError("MALFORMED", "empty token");
  }
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new LicenseError("MALFORMED", `expected 3 segments, got ${parts.length}`);
  }
  const [version, payloadB64, sigB64] = parts;
  if (version !== TOKEN_VERSION) {
    throw new LicenseError("UNSUPPORTED_VERSION", `unknown version: ${version}`);
  }
  if (!payloadB64 || !sigB64) {
    throw new LicenseError("MALFORMED", "empty payload or signature segment");
  }
  let payloadBytes: Uint8Array;
  let signature: Uint8Array;
  try {
    payloadBytes = base64urlDecode(payloadB64);
    signature = base64urlDecode(sigB64);
  } catch {
    throw new LicenseError("MALFORMED", "base64url decode failed");
  }
  if (signature.length !== 64) {
    throw new LicenseError("MALFORMED", `signature must be 64 bytes, got ${signature.length}`);
  }
  return { payloadBytes, signature };
}

/**
 * Assembles the wire form from already-encoded payload bytes + signature.
 * Used by sign — verify never re-encodes.
 */
export function encodeToken(payloadBytes: Uint8Array, signature: Uint8Array): string {
  return [TOKEN_VERSION, base64urlEncode(payloadBytes), base64urlEncode(signature)].join(".");
}

// ─── base64url (RFC 4648 §5, no padding) ─────────────────────────────────────

export function base64urlEncode(bytes: Uint8Array): string {
  // btoa works in both Node 18+ and browsers. Manual binary string
  // because btoa rejects non-Latin1 chars and bytes can be anything.
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64urlDecode(s: string): Uint8Array {
  // Re-pad to a multiple of 4 — atob requires it.
  const pad = s.length % 4;
  const padded = pad ? s + "=".repeat(4 - pad) : s;
  const normalized = padded.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(normalized);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
