/**
 * Fetch wrapper that attaches the activated license token to paid
 * API requests so #344's `requireLicense` server-side gate can
 * verify them.
 *
 * Wire pattern:
 *
 *   import { fetchWithLicense } from "@/lib/license/fetch-with-license";
 *
 *   const res = await fetchWithLicense("/api/generate/world", {
 *     method: "POST",
 *     body: JSON.stringify({ ... }),
 *   });
 *
 *   if (res.status === 402) {
 *     // Server says no license; demo client tampered, or UI gate is
 *     // out of sync. The wrapper has already fired
 *     // `mythx:license-payment-required` on window — a global
 *     // listener can surface the upsell modal centrally.
 *     return;
 *   }
 *
 * Behavior:
 *   - Reads the token via the same `getLicenseStorage()` adapter the
 *     activation modal uses (Tauri keychain on desktop, WebStorage in
 *     web preview).
 *   - Token present → attaches `X-MythX-License: <token>`. The server
 *     verifies it; on success the route does paid work.
 *   - Token absent → request goes through unmodified. Paid routes
 *     reply 402 with a structured body (see `requireLicense`); demo
 *     routes (no `requireLicense` wrap) work either way.
 *   - On a 402 response, dispatches a `mythx:license-payment-required`
 *     CustomEvent on window with the response body's `gate` and
 *     `reason` fields. Callers can listen centrally to pop the
 *     upsell modal regardless of which call site failed, without
 *     coupling fetch sites to UI concerns.
 *
 * Don't use this for unauthenticated endpoints (e.g. `/api/license/issue`
 * Stripe webhook, public marketing pages). Use it for routes that
 * `requireLicense`-wrap on the server side.
 */

import { getLicenseStorage } from "./client";

/** HTTP header the server gate reads (matches `apps/web/src/lib/license/server.ts`). */
const HEADER_NAME = "X-MythX-License";

/** Custom event fired on `window` when the server returns 402. */
export const LICENSE_PAYMENT_REQUIRED_EVENT = "mythx:license-payment-required" as const;

export interface PaymentRequiredEventDetail {
  /** Gate name from the server response, if present. */
  gate?: string;
  /** Reason code from the server response, if present. */
  reason?: string;
}

export type LicensePaymentRequiredEvent = CustomEvent<PaymentRequiredEventDetail>;

/**
 * Drop-in async fetch that attaches the license header and emits a
 * CustomEvent on 402 so a global listener can surface the upsell.
 *
 * Returns the raw Response unchanged — callers handle status codes
 * however they normally would. The 402 event is purely an additional
 * notification channel; not consuming it is fine if the caller wants
 * to handle 402 inline.
 */
export async function fetchWithLicense(
  input: RequestInfo | URL,
  init: RequestInit = {}
): Promise<Response> {
  // Seed from Request.headers when input is a Request so caller-set
  // headers (Authorization, Content-Type, etc.) aren't dropped, then
  // overlay init.headers so explicit overrides still win.
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  if (init.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));

  // Best-effort attach: storage failures (locked keychain, etc.) fall
  // through to "no header sent" rather than crashing the request.
  // The server will 402, the global listener will surface the modal,
  // and the user can re-activate.
  try {
    const token = await getLicenseStorage().read();
    if (token) headers.set(HEADER_NAME, token);
  } catch (err) {
    console.warn("[license-fetch] storage read failed; sending without header:", err);
  }

  const res = await fetch(input, { ...init, headers });

  if (res.status === 402) {
    await dispatchPaymentRequired(res);
  }

  return res;
}

/**
 * Read the 402 body shape produced by `requireLicense` and emit the
 * event. The body is `{ error, gate, reason, upgrade }` — we only
 * forward `gate` and `reason` (upgrade is for non-UI clients like
 * the CLI).
 *
 * Clones the response before reading so the caller can still
 * `.json()` / `.text()` on the original.
 */
async function dispatchPaymentRequired(res: Response): Promise<void> {
  if (typeof window === "undefined") return;
  let detail: PaymentRequiredEventDetail = {};
  try {
    const body = (await res.clone().json()) as { gate?: unknown; reason?: unknown };
    detail = {
      gate: typeof body.gate === "string" ? body.gate : undefined,
      reason: typeof body.reason === "string" ? body.reason : undefined,
    };
  } catch {
    // Non-JSON 402 body (e.g. a proxy intercepted with HTML). Fire
    // the event with empty detail so listeners can still react
    // generically.
  }
  const event: LicensePaymentRequiredEvent = new CustomEvent(LICENSE_PAYMENT_REQUIRED_EVENT, {
    detail,
  });
  window.dispatchEvent(event);
}
