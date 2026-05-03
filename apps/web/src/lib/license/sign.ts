/**
 * License signing helper used by the Stripe webhook route.
 *
 * Wraps the kit's pure `signLicense` with env-var loading + a lazy
 * private-key cache. Imports are tree-shaken so the kit's verify
 * + types stay out of this bundle.
 *
 * Required env at runtime:
 *   LICENSE_SIGNING_PRIVATE_KEY   64-char hex Ed25519 private key
 *
 * Generate during one-time bootstrap:
 *   import { generateKeypair } from "@mythxengine/license-kit/sign";
 *   const { privateKey, publicKey } = await generateKeypair();
 *   // privateKey → LICENSE_SIGNING_PRIVATE_KEY env on the backend
 *   // publicKey  → LICENSE_PUBLIC_KEY env at desktop build time
 */

import { signLicense as kitSignLicense, type PrivateKeyInput } from "@mythxengine/license-kit/sign";
import type { LicensePayload } from "@mythxengine/license-kit";

let cachedKey: PrivateKeyInput | null = null;

function getPrivateKey(): PrivateKeyInput {
  if (cachedKey) return cachedKey;
  const raw = process.env.LICENSE_SIGNING_PRIVATE_KEY;
  if (!raw) {
    throw new Error(
      "LICENSE_SIGNING_PRIVATE_KEY is not set — generate one via " +
        "@mythxengine/license-kit/sign:generateKeypair() and add to env"
    );
  }
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error("LICENSE_SIGNING_PRIVATE_KEY must be 64 hex chars (raw 32-byte Ed25519 key)");
  }
  cachedKey = raw;
  return cachedKey;
}

export async function signLicensePayload(payload: LicensePayload): Promise<string> {
  return kitSignLicense(payload, getPrivateKey());
}

/**
 * Test helper — clears the cached key so unit tests can swap envs
 * mid-run. Production callers never need this.
 */
export function __resetSigningKeyCacheForTests(): void {
  cachedKey = null;
}
