/**
 * Shared types for license issuance + validation.
 *
 * Imported by both the backend (signs tokens) and the desktop app
 * (verifies tokens). Pure types — no runtime imports.
 */

/**
 * The semantic content of a license. CBOR-encoded, Ed25519-signed,
 * then wire-encoded as `v1.<payload>.<sig>`.
 *
 * Fields are kept short (one-letter or short-word keys) because the
 * payload travels in user-pasted strings — every byte matters for
 * the visual size of the token in emails.
 */
export interface LicensePayload {
  /** Stable per-license UUID. */
  id: string;
  /** Stripe customer ID — for support resends + audit trail. */
  cust: string;
  /** ISO timestamp of when the customer paid. */
  iat: string;
  /** Tier slug. v1 has only "lifetime". */
  tier: LicenseTier;
  /**
   * Inclusive ISO timestamp — versions BUILT on or before this date
   * verify successfully. Versions built after this don't fail outright,
   * they're flagged as `expired: true` in the LicenseStatus so the UI
   * can show a "your updates expired, please renew" affordance while
   * still letting the user run the version they have.
   */
  updates_until: string;
  /** Stripe Checkout session ID — debug aid, not load-bearing. */
  ck: string;
}

/**
 * License tiers the system understands.
 *
 * `"demo"` is NOT a real license tier — there's no token for it. It's
 * the absence of a valid license. Modeled as a tier so consumers can
 * `switch` over `status.tier` exhaustively.
 */
export type LicenseTier = "lifetime" | "demo";

/**
 * Fully-resolved license status as the rest of the app sees it.
 *
 * Returned by `getLicenseStatus()` — already verified, already
 * cross-checked against the build date. Consumers don't have to
 * re-verify, just read.
 */
export interface LicenseStatus {
  /** "lifetime" iff a valid token is in the keychain; otherwise "demo". */
  tier: LicenseTier;
  /** License UUID, or null in demo mode. */
  id: string | null;
  /**
   * ISO date the user's update window ends. After this, they keep the
   * version they have (and any version built before this), but later
   * builds verify with `expired: true`.
   */
  updatesUntil: string | null;
  /**
   * True when the running app version was built after `updatesUntil`.
   * Demo mode is NOT "expired" — that's `tier === "demo"`. Use
   * `isPaid(status)` to check entitlement, not `!expired`.
   */
  expired: boolean;
  /** Raw payload, exposed for support / debug. Null in demo mode. */
  payload: LicensePayload | null;
}

/**
 * Discriminated error class so consumers can switch over `code`
 * without parsing message strings. Thrown by `verifyLicense`; the
 * higher-level `getLicenseStatus` catches these and returns the
 * demo status instead so the app boots even with a bad token.
 */
export class LicenseError extends Error {
  constructor(
    public readonly code: "UNSUPPORTED_VERSION" | "MALFORMED" | "BAD_SIGNATURE" | "BAD_PAYLOAD",
    message?: string
  ) {
    super(message ?? code);
    this.name = "LicenseError";
  }
}
