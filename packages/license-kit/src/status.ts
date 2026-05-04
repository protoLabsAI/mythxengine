/**
 * High-level license status — what the rest of the app sees.
 *
 * `getLicenseStatus(opts)` reads the stored token, verifies it against
 * the embedded public key, cross-checks the build date, and returns a
 * fully-resolved `LicenseStatus`. A bad/missing/expired token yields
 * the demo status — never throws — so the app boots cleanly even when
 * the keychain is corrupt or the token was tampered with.
 *
 * `activateLicense(token, opts)` verifies + persists. Throws `LicenseError`
 * on a bad token so the activation modal can surface a precise reason.
 *
 * `deactivateLicense(opts)` wipes storage. Used by the "deactivate this
 * device" flow + by tests.
 *
 * `isPaid(status)` is the convenience predicate every gate uses.
 */

import { verifyLicense, type PublicKeyInput } from "./verify.js";
import type { LicenseStatus, LicensePayload } from "./types.js";
import type { LicenseStorage } from "./storage.js";

export interface LicenseStatusOptions {
  /** Where the activated token lives. */
  storage: LicenseStorage;
  /** Public key the token must verify against. */
  publicKey: PublicKeyInput;
  /**
   * ISO date the running build was produced. A token whose
   * `updates_until` is BEFORE this date returns `expired: true`.
   *
   * Optional — when omitted, `expired` is always false (suitable for
   * tests + dev preview where the build-date contract isn't wired yet).
   */
  buildDate?: string;
}

const DEMO_STATUS: LicenseStatus = Object.freeze({
  tier: "demo",
  id: null,
  updatesUntil: null,
  expired: false,
  payload: null,
});

/**
 * Read + verify the activated token. Returns demo status on:
 *   - no token in storage
 *   - storage read failure (logged, not thrown — keep the app booting)
 *   - token failed verification (likely tampered or signed by another key)
 *
 * Returns the full lifetime status otherwise, with `expired` set
 * according to the build-date check.
 */
export async function getLicenseStatus(opts: LicenseStatusOptions): Promise<LicenseStatus> {
  let token: string | null;
  try {
    token = await opts.storage.read();
  } catch (err) {
    console.warn("[license-kit] storage.read failed; falling back to demo:", err);
    return DEMO_STATUS;
  }
  if (!token) return DEMO_STATUS;

  let payload: LicensePayload;
  try {
    payload = await verifyLicense(token, opts.publicKey);
  } catch (err) {
    // Verification failure is structural (bad signature, malformed,
    // unknown version, bad payload). Log so support can ask the user
    // for the error code from devtools, then fall back to demo so the
    // app still works — the user can re-activate from the modal.
    console.warn("[license-kit] verify failed; falling back to demo:", err);
    return DEMO_STATUS;
  }

  return {
    tier: payload.tier,
    id: payload.id,
    updatesUntil: payload.updates_until,
    expired: resolveExpired(opts.buildDate, payload.updates_until),
    payload,
  };
}

/**
 * Verify + persist a fresh token. Throws `LicenseError` on bad token
 * (so the activation modal can show a precise reason); throws on
 * storage write failure (the user needs to know if their keychain
 * couldn't take the value).
 *
 * Returns the resolved status — same shape `getLicenseStatus` returns,
 * so the activation flow can update its UI from the same source of
 * truth without re-reading.
 */
export async function activateLicense(
  token: string,
  opts: LicenseStatusOptions
): Promise<LicenseStatus> {
  // Verify FIRST, persist SECOND. We never want a bad token sitting
  // in storage waiting to confuse the next boot.
  const payload = await verifyLicense(token, opts.publicKey);
  await opts.storage.write(token);

  return {
    tier: payload.tier,
    id: payload.id,
    updatesUntil: payload.updates_until,
    expired: resolveExpired(opts.buildDate, payload.updates_until),
    payload,
  };
}

/**
 * Compute the `expired` flag from build date + update window.
 *
 * - No buildDate (tests, dev preview without env wired) → never expired.
 * - Malformed buildDate → fail closed (treat as expired). NaN > x is
 *   always false, so without this guard a typo'd build date would let
 *   stale builds slip past the update gate forever.
 * - assertValidPayload ensured updates_until is parseable already, but
 *   we Date.parse it here too so the function is self-contained.
 */
function resolveExpired(buildDate: string | undefined, updatesUntil: string): boolean {
  if (!buildDate) return false;
  const buildMs = Date.parse(buildDate);
  if (Number.isNaN(buildMs)) return true;
  return buildMs > Date.parse(updatesUntil);
}

/**
 * Wipe the stored token. Returns the demo status that the rest of the
 * app should adopt immediately — the caller is responsible for telling
 * the UI / event bus about the change.
 */
export async function deactivateLicense(
  opts: Pick<LicenseStatusOptions, "storage">
): Promise<LicenseStatus> {
  await opts.storage.clear();
  return DEMO_STATUS;
}

/**
 * Convenience predicate every feature gate uses:
 *
 *   if (!isPaid(status)) return <UpsellTile />;
 *
 * Treats expired updates as still "paid" for entitlement purposes —
 * the user who paid for the version they're running deserves to keep
 * using the features they bought. Expired only blocks NEW updates.
 */
export function isPaid(status: LicenseStatus): boolean {
  return status.tier === "lifetime";
}
