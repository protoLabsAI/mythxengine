/**
 * @mythxengine/license-kit — license issuance + verification.
 *
 * This barrel re-exports types only by default. Crypto + storage +
 * status entry points are subpath-imported so consumers don't pull
 * @noble/ed25519 + cbor2 into a bundle that just needs the types.
 *
 *   import type { LicensePayload, LicenseStatus } from "@mythxengine/license-kit";
 *   import { verifyLicense } from "@mythxengine/license-kit/verify";
 *   import { signLicense, generateKeypair } from "@mythxengine/license-kit/sign";
 *   import { getLicenseStatus, activateLicense, isPaid } from "@mythxengine/license-kit/status";
 *   import { MemoryLicenseStorage, WebStorageLicenseStorage } from "@mythxengine/license-kit/storage";
 *
 * The Tauri OS-keychain LicenseStorage adapter lives in apps/desktop
 * (depends on tauri-plugin-keyring); the kit ships only the universal
 * implementations.
 */

export type { LicensePayload, LicenseTier, LicenseStatus } from "./types.js";
export { LicenseError } from "./types.js";
