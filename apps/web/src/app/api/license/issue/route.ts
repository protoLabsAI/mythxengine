/**
 * Stripe Checkout webhook → license issuance.
 *
 * Subscribed events:
 *   - `checkout.session.completed` — fires for synchronous payments.
 *     For async payment methods (ACH, SEPA) it fires BEFORE the funds
 *     settle, so we gate on `payment_status === "paid"` to avoid
 *     issuing licenses to customers who haven't actually paid.
 *   - `checkout.session.async_payment_succeeded` — fires later when
 *     a previously-pending async payment settles. Same fulfillment
 *     path, same idempotency.
 *
 * On a fulfillment-eligible event:
 *   1. Verify Stripe's signature (rejects forged webhooks).
 *   2. Validate the payload subset we use (Zod, not blind cast).
 *   3. Dedupe by `checkout_session_id` against the licenses table.
 *   4. Mint a new UUIDv4 license id + ISO timestamps.
 *   5. Sign the LicensePayload via the kit (Ed25519 + canonical CBOR).
 *   6. Persist the audit row (without the token — it's re-derivable).
 *   7. Email the token to the customer.
 *
 * Idempotency: Stripe re-delivers webhooks. We have two layers of
 * defense — an in-memory check via findByCheckoutSession before
 * minting, AND the UNIQUE constraint on checkout_session_id catches
 * any race that slips past. Both return 200 to acknowledge so Stripe
 * stops retrying.
 *
 * See docs/license-system-spec.md §3 for the architectural detail.
 */

import { NextResponse, type NextRequest } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import type { LicensePayload } from "@mythxengine/license-kit";
import { signLicensePayload } from "@/lib/license/sign";
import { sendLicenseEmail, LicenseEmailConfigError } from "@/lib/license/email";
import { getLicenseManager } from "@/lib/license/manager";

/**
 * Schema for the subset of `Stripe.Checkout.Session` we depend on.
 * Webhook payloads are external input — even though they're signed,
 * Stripe can ship new shapes (or drop fields), and we'd rather fail
 * loudly with a 400 than silently pass garbage into the signing flow.
 *
 * `customer` is `string | { id: string } | null` on Stripe's side; we
 * accept either and normalize below. Email/name are optional because
 * Stripe omits `customer_details` for some payment-method/region combos.
 */
const CheckoutSessionSchema = z.object({
  id: z.string().min(1),
  customer: z.union([z.string().min(1), z.object({ id: z.string().min(1) }), z.null()]).optional(),
  customer_details: z
    .object({
      email: z.string().email().nullable().optional(),
      name: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  // Stripe's documented values; only `paid` and `no_payment_required`
  // mean "don't issue access yet, payment will settle async or never
  // settled at all". See payment_status in the Checkout Session API.
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
});

/**
 * Events that grant a license: the immediate-payment path
 * (`completed` with `payment_status === "paid"`) AND the delayed-
 * payment success path (`async_payment_succeeded`, fired after an
 * ACH/SEPA-style payment settles). Listening for both is Stripe's own
 * fulfillment recommendation.
 */
const FULFILLMENT_EVENT_TYPES = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);

// Edge runtime can't load better-sqlite3 (native module). Pin to node.
export const runtime = "nodejs";
// Stripe webhooks send the raw body; Next 15 needs explicit dynamic so
// the body isn't cached / pre-parsed.
export const dynamic = "force-dynamic";

/**
 * Add one calendar year (UTC) to `from`. Using fixed-millisecond math
 * (`365 * 24h`) silently expires annual licenses a day early whenever
 * the window crosses Feb 29.
 */
function addCalendarYear(from: Date): Date {
  const next = new Date(from.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + 1);
  return next;
}

let cachedStripe: Stripe | null = null;
function getStripe(): Stripe {
  if (cachedStripe) return cachedStripe;
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    throw new Error("STRIPE_SECRET_KEY is not set");
  }
  cachedStripe = new Stripe(secret);
  return cachedStripe;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  // Missing webhook secret is a deploy bug → 503 (transient from
  // Stripe's POV; an operator will fix the env and Stripe will retry).
  if (!webhookSecret) {
    return NextResponse.json({ error: "stripe webhook is not configured" }, { status: 503 });
  }
  // Missing signature header is a malformed request, NOT a server
  // misconfiguration. 400 tells Stripe (or whoever sent it) the
  // problem is on their end — Stripe doesn't retry 4xx responses,
  // which is correct here.
  if (!sig) {
    return NextResponse.json({ error: "missing stripe-signature header" }, { status: 400 });
  }
  // Missing API key is a deploy bug → 503 (paired with the webhook
  // secret check above). Without this, getStripe() would throw and
  // the caller below would mask it as 400 "bad signature".
  if (!process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "stripe is not configured" }, { status: 503 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, sig, webhookSecret);
  } catch (err) {
    return NextResponse.json(
      { error: "bad signature", detail: (err as Error).message },
      { status: 400 }
    );
  }

  // We only act on fulfillment events. Acknowledge other event types
  // with 200 so Stripe doesn't retry — sending a 4xx for events we
  // simply don't subscribe to triggers Stripe's retry backoff.
  if (!FULFILLMENT_EVENT_TYPES.has(event.type)) {
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  // Validate the subset of the session we depend on at the API
  // boundary. Webhooks are external input — even with signature
  // verification, a shape change from Stripe should fail loudly here
  // rather than silently flow garbage through the signing path.
  const parsed = CheckoutSessionSchema.safeParse(event.data.object);
  if (!parsed.success) {
    console.error("[license-issue] malformed checkout session payload:", parsed.error.issues);
    return NextResponse.json(
      { error: "malformed checkout session", detail: parsed.error.message },
      { status: 400 }
    );
  }
  const session = parsed.data;

  // Critical: `checkout.session.completed` fires for async payment
  // methods (ACH, SEPA) BEFORE the funds settle. Issuing a license at
  // that point grants access to a customer who hasn't actually paid
  // yet (and may never settle). Gate on payment_status; the matching
  // `async_payment_succeeded` event will land later with status=paid
  // and we'll mint then.
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
    return NextResponse.json({
      ok: true,
      pending: true,
      payment_status: session.payment_status,
    });
  }

  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null);
  const email = session.customer_details?.email ?? null;

  if (!stripeCustomerId) {
    // Should never happen for completed checkouts, but defend the contract.
    return NextResponse.json({ error: "checkout session has no customer id" }, { status: 400 });
  }

  const mgr = getLicenseManager();

  // First-line idempotency — if we've already minted for this checkout
  // session, return the existing record without re-emailing. (Re-email
  // is intentionally NOT triggered here; that's what /resend is for.)
  const existing = mgr.findByCheckoutSession(session.id);
  if (existing) {
    return NextResponse.json({ ok: true, deduped: true, license_id: existing.id });
  }

  const id = crypto.randomUUID();
  const issuedAt = new Date().toISOString();
  const updatesUntil = addCalendarYear(new Date()).toISOString();

  const payload: LicensePayload = {
    id,
    cust: stripeCustomerId,
    iat: issuedAt,
    tier: "lifetime",
    updates_until: updatesUntil,
    ck: session.id,
  };

  let token: string;
  try {
    token = await signLicensePayload(payload);
  } catch (err) {
    // Signing failure (missing/malformed env key) is a deploy bug,
    // not the customer's. Return 5xx so Stripe retries — by the time
    // it does, an operator will have noticed the loud env error.
    console.error("[license-issue] sign failed:", err);
    return NextResponse.json({ error: "signing key misconfigured" }, { status: 500 });
  }

  const inserted = mgr.create({
    id,
    stripeCustomerId,
    checkoutSessionId: session.id,
    email,
    tier: "lifetime",
    issuedAt,
    updatesUntil,
    tokenLast8: token.slice(-8),
  });

  if (!inserted) {
    // Race lost to a concurrent webhook delivery — the other thread
    // already inserted + emailed. Acknowledge without a second email.
    const winner = mgr.findByCheckoutSession(session.id);
    return NextResponse.json({
      ok: true,
      deduped: true,
      license_id: winner?.id ?? null,
    });
  }

  // Email handling has two failure modes we treat differently:
  //
  //   1. Config error (LicenseEmailConfigError) — the deploy is broken
  //      (no vendor wired, prod without LICENSE_EMAIL_ENABLED, etc).
  //      Propagate as 5xx so Stripe retries: by the next retry an
  //      operator should have noticed the env error and fixed it.
  //      The license row IS already in the DB — the retry will dedupe
  //      via findByCheckoutSession and just attempt the email again.
  //
  //   2. Transient delivery failure (vendor down, rate-limit, network)
  //      — log + continue. Customer's license is recorded; they can
  //      hit /resend on a support ticket. A real production setup
  //      would queue this onto a retry-able outbox job instead.
  if (email) {
    try {
      await sendLicenseEmail({
        to: email,
        customerName: session.customer_details?.name ?? null,
        token,
        updatesUntil,
      });
    } catch (err) {
      if (err instanceof LicenseEmailConfigError) {
        console.error("[license-issue] email config error (will retry):", err);
        return NextResponse.json(
          { error: "license email not configured", detail: err.message },
          { status: 503 }
        );
      }
      console.error("[license-issue] email send failed:", err);
    }
  } else {
    console.warn(`[license-issue] no email on checkout session ${session.id}`);
  }

  return NextResponse.json({ ok: true, license_id: id });
}
