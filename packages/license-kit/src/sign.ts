/**
 * Backend-only license signing. Imported by the Stripe webhook
 * route after `checkout.session.completed` to mint a token for
 * the new customer.
 *
 * Key handling:
 * - Private key lives in `LICENSE_SIGNING_PRIVATE_KEY` env (raw 32-byte
 *   hex). NEVER commit, NEVER log, NEVER ship in a client bundle.
 * - Public key is derived on-demand for `signLicense` (cheap), so the
 *   backend doesn't need to store both.
 *
 * Determinism:
 * - CBOR encoding is canonical → identical payloads produce identical
 *   bytes → identical signatures. This is what makes "resend the
 *   same license" work without storing the original token: re-signing
 *   the same payload gives back the same string.
 */

import * as ed25519 from "@noble/ed25519";
import { encode as cborEncode } from "cbor2";
import type { LicensePayload } from "./types.js";
import { assertValidPayload } from "./payload.js";
import { encodeToken } from "./wire.js";

/**
 * Generates a fresh Ed25519 keypair. Use during one-time bootstrap
 * to seed the LICENSE_SIGNING_PRIVATE_KEY + LICENSE_PUBLIC_KEY env
 * vars; never call at runtime.
 *
 * Returns hex strings — easy to paste into a secret manager.
 */
export async function generateKeypair(): Promise<{
  privateKey: string;
  publicKey: string;
}> {
  const privateKey = ed25519.utils.randomPrivateKey();
  const publicKey = await ed25519.getPublicKeyAsync(privateKey);
  return {
    privateKey: bytesToHex(privateKey),
    publicKey: bytesToHex(publicKey),
  };
}

/**
 * Signs a license payload with the configured private key.
 *
 * Same `payload` + same key → same token bytes (deterministic Ed25519
 * + canonical CBOR). That property is what backs the resend flow:
 * we don't store tokens, we re-derive them from the DB row.
 */
export async function signLicense(
  payload: LicensePayload,
  privateKey: PrivateKeyInput
): Promise<string> {
  // Validate before encoding — same contract verify enforces, applied
  // at the source. Without this a bad cast / JS caller / malformed
  // upstream payload could mint a token that fails verification
  // downstream; failing here surfaces the bug at the boundary.
  assertValidPayload(payload);
  const skBytes = normalizePrivateKey(privateKey);
  const payloadBytes = cborEncode(payload);
  const signature = await ed25519.signAsync(payloadBytes, skBytes);
  return encodeToken(payloadBytes, signature);
}

// ─── key handling ───────────────────────────────────────────────────────────

/**
 * Accept either raw bytes (32-byte Uint8Array) or hex string (64 chars).
 * Symmetrical with the `PublicKeyInput` shape on the verify side.
 */
export type PrivateKeyInput = Uint8Array | string;

function normalizePrivateKey(key: PrivateKeyInput): Uint8Array {
  if (key instanceof Uint8Array) {
    if (key.length !== 32) {
      throw new Error(`private key must be 32 bytes, got ${key.length}`);
    }
    return key;
  }
  if (typeof key === "string") {
    if (!/^[0-9a-fA-F]{64}$/.test(key)) {
      throw new Error("private key string must be 64 hex chars");
    }
    return hexToBytes(key);
  }
  throw new Error("private key must be Uint8Array or hex string");
}

function bytesToHex(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    s += bytes[i].toString(16).padStart(2, "0");
  }
  return s;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}
