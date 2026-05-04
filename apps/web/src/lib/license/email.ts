/**
 * License email delivery.
 *
 * Stub implementation: logs to stdout in dev/test, **throws in
 * production** so a deploy without an email vendor wired up fails
 * loudly instead of silently dropping customer license emails (and
 * leaking the token through the dev log path).
 *
 * Mode resolution:
 *   - NODE_ENV !== "production" AND LICENSE_EMAIL_ENABLED unset
 *     → stub mode. Logs to stdout (token included so a dev can copy
 *       it for manual activation testing). Returns `delivered: false`.
 *   - LICENSE_EMAIL_ENABLED === "true"
 *     → throws "no vendor configured" until the real vendor is wired
 *       (intentional safety net so we don't ship stub-only).
 *   - Anything else in production
 *     → throws (covers the case where someone deploys without setting
 *       LICENSE_EMAIL_ENABLED at all). Stub mode in production would
 *       silently drop emails AND leak the token to logs — both unsafe.
 *
 * Keeping the function signature stable lets the webhook route + tests
 * work end-to-end without picking the vendor today.
 */

export interface LicenseEmailInput {
  /** Customer email captured at Stripe checkout. */
  to: string;
  /** Optional name from Stripe; null when checkout didn't collect it. */
  customerName: string | null;
  /** The signed license token. ~250 chars, single line. */
  token: string;
  /** ISO timestamp until which updates are included. Shown in copy. */
  updatesUntil: string;
}

export interface LicenseEmailResult {
  /** Vendor-specific message id for support cross-reference. */
  messageId: string;
  /** Did this run actually contact a vendor, or was it a logged stub? */
  delivered: boolean;
}

/**
 * Tagged error for environment / vendor-config problems (vs. transient
 * delivery errors from a wired vendor). The webhook route uses this to
 * decide whether to swallow + log (transient) or propagate as 5xx so
 * Stripe retries until an operator fixes the deploy (config).
 */
export class LicenseEmailConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LicenseEmailConfigError";
  }
}

/**
 * Send the license email. Returns once the vendor accepts (or the
 * stub log is written). Throws on send failure so the caller can
 * decide whether to retry or queue.
 *
 * Stub behavior (current):
 *   - LICENSE_EMAIL_ENABLED unset → log to stdout, return delivered=false.
 *     This is the right default in dev + tests.
 *   - LICENSE_EMAIL_ENABLED=true and no vendor configured → throw
 *     loudly so we don't silently drop production sends.
 */
export async function sendLicenseEmail(input: LicenseEmailInput): Promise<LicenseEmailResult> {
  const enabled = process.env.LICENSE_EMAIL_ENABLED === "true";
  const isProduction = process.env.NODE_ENV === "production";

  if (enabled) {
    // Vendor not yet wired. Fail loud rather than silently dropping —
    // this is the safety net that catches "we shipped before
    // configuring email."
    throw new LicenseEmailConfigError(
      "LICENSE_EMAIL_ENABLED=true but no email vendor is configured. " +
        "Wire one in apps/web/src/lib/license/email.ts before shipping."
    );
  }

  if (isProduction) {
    // Stub mode in production would silently drop customer emails AND
    // log the token (sensitive — anyone with log access could activate).
    // Refuse to run; force the deploy to set LICENSE_EMAIL_ENABLED + a
    // real vendor, OR explicitly opt into the stub via NODE_ENV.
    throw new LicenseEmailConfigError(
      "License email is not configured for production. " +
        "Set LICENSE_EMAIL_ENABLED=true and wire a vendor in " +
        "apps/web/src/lib/license/email.ts."
    );
  }

  // Dev / test stub. Emit a structured log so it's grep-able and so
  // anyone running locally with `pnpm dev` can copy the token out of
  // the terminal to test activation manually.
  const id = `stub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  console.log(
    `[license-email] STUB SEND (NODE_ENV=${process.env.NODE_ENV ?? "unset"})\n` +
      `  to:            ${input.to}\n` +
      `  customer:      ${input.customerName ?? "(unknown)"}\n` +
      `  updates_until: ${input.updatesUntil}\n` +
      `  token:         ${input.token}\n` +
      `  message_id:    ${id}`
  );
  return { messageId: id, delivered: false };
}
