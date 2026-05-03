/**
 * @mythxengine/license-kit — license issuance + verification.
 *
 * This barrel re-exports types only by default. Crypto entry points
 * are subpath-imported so consumers don't accidentally pull
 * @noble/ed25519 + cbor2 into a bundle that just needs the types.
 *
 *   import type { LicensePayload, LicenseStatus } from "@mythxengine/license-kit";
 *   import { verifyLicense } from "@mythxengine/license-kit/verify";
 *   import { signLicense } from "@mythxengine/license-kit/sign";
 *
 * The keychain + status helpers will land in a follow-up package
 * (Tauri-specific) once this core ships.
 */

export type { LicensePayload, LicenseTier, LicenseStatus } from "./types.js";
export { LicenseError } from "./types.js";
