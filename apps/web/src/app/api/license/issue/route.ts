/**
 * Stripe Checkout webhook → license issuance.
 *
 * Subscribed event: `checkout.session.completed`. On receipt:
 *   1. Verify Stripe's signature (rejects forged webhooks).
 *   2. Dedupe by `checkout_session_id` against the licenses table.
 *   3. Mint a new UUIDv4 license id + ISO timestamps.
 *   4. Sign the LicensePayload via the kit (Ed25519 + canonical CBOR).
 *   5. Persist the audit row (without the token — it's re-derivable).
 *   6. Email the token to the customer.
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
import type { LicensePayload } from "@mythxengine/license-kit";
import { signLicensePayload } from "@/lib/license/sign";
import { sendLicenseEmail } from "@/lib/license/email";
import { getLicenseManager } from "@/lib/license/manager";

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

  // We only act on completed checkouts. Acknowledge other event types
  // with 200 so Stripe doesn't retry — sending a 4xx for events we
  // simply don't subscribe to triggers Stripe's retry backoff.
  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ ok: true, ignored: event.type });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : session.customer?.id;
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

  // Email is best-effort: log + continue if it fails so the customer's
  // license is still recorded. They can hit /resend on a support ticket.
  // A real production setup would queue this onto a retry-able job.
  if (email) {
    try {
      await sendLicenseEmail({
        to: email,
        customerName: session.customer_details?.name ?? null,
        token,
        updatesUntil,
      });
    } catch (err) {
      console.error("[license-issue] email send failed:", err);
    }
  } else {
    console.warn(`[license-issue] no email on checkout session ${session.id}`);
  }

  return NextResponse.json({ ok: true, license_id: id });
}
