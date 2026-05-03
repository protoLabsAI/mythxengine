/**
 * License email delivery.
 *
 * Stub implementation: logs to stdout in dev, throws in production
 * unless `LICENSE_EMAIL_ENABLED` is explicitly set. The real sender
 * (Resend, Postmark, etc.) gets wired in once we have a vendor and
 * the warm-indie copy template is final.
 *
 * Keeping the function signature stable now lets the webhook route
 * + tests work end-to-end without picking the vendor today.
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

  if (!enabled) {
    // Dev / test path. Emit a structured log so it's grep-able and so
    // anyone running locally with `pnpm dev` can copy the token out
    // of the terminal to test activation manually.
    const id = `stub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    console.log(
      `[license-email] STUB SEND (LICENSE_EMAIL_ENABLED unset)\n` +
        `  to:            ${input.to}\n` +
        `  customer:      ${input.customerName ?? "(unknown)"}\n` +
        `  updates_until: ${input.updatesUntil}\n` +
        `  token:         ${input.token}\n` +
        `  message_id:    ${id}`
    );
    return { messageId: id, delivered: false };
  }

  // Vendor not yet wired. Fail loud rather than silently dropping —
  // this is the production safety net that catches "we shipped before
  // configuring email."
  throw new Error(
    "LICENSE_EMAIL_ENABLED=true but no email vendor is configured. " +
      "Wire one in apps/web/src/lib/license/email.ts before shipping."
  );
}
