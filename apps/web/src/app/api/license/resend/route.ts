/**
 * License resend — re-mint + re-email an existing customer's license.
 *
 * Public endpoint, IP-rate-limited. The use case is:
 *
 *   "I lost my license email, I never got it, my filter ate it,
 *    I'm setting up a new machine and don't have it handy."
 *
 * Flow:
 *   1. Validate request body (email).
 *   2. Look up the customer's most-recent active license by email.
 *   3. Re-sign the SAME payload from the persisted row. Because the
 *      kit uses canonical CBOR + Ed25519, same input = byte-identical
 *      output, so we don't need to have stored the original token.
 *   4. Send the same license email.
 *
 * Privacy / abuse considerations:
 *   - Always returns 200 regardless of whether the email matched.
 *     "Yes, an email is on its way if we have a license for that
 *     address" — never confirms or denies whether someone bought.
 *     Otherwise the endpoint becomes a customer-enumeration oracle.
 *   - Rate-limited per IP (memory-only, fine for this volume — a
 *     real distributed setup would back this with Redis/KV).
 *   - Revoked licenses are NOT resent. The audit row is preserved
 *     for the revocation history; the customer is silently dropped.
 *
 * See docs/license-system-spec.md §3.5.
 */

import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import type { LicensePayload } from "@mythxengine/license-kit";
import { signLicensePayload } from "@/lib/license/sign";
import { sendLicenseEmail, LicenseEmailConfigError } from "@/lib/license/email";
import { getLicenseManager } from "@/lib/license/manager";

// Edge runtime can't load better-sqlite3 (native module). Pin to node.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ResendBodySchema = z.object({
  email: z.string().email().max(254),
});

// ─── rate limiting ──────────────────────────────────────────────────────────
//
// Per-IP token bucket: 5 requests / 10 minutes. Generous enough that
// a customer hammering "resend" out of frustration gets through, tight
// enough that an enumeration script gets bored fast.
//
// Memory-only — fine because (a) this volume is single-digit per day
// in steady state, (b) a multi-process deploy gets per-process limits
// which is still ~5x stricter than nothing, (c) Stripe webhook is the
// hot path, not this. Swap for Redis/KV when we have either.
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

// Bookkeeping for the periodic sweep. Without this, expired buckets
// only get pruned when the same IP comes back, which never happens
// for drive-by scanner traffic — the map grows unbounded for the
// life of the process. Sweeping at most once per window is cheap
// (O(n) scan amortized over thousands of requests) and bounds the
// map size to roughly the number of distinct IPs we saw in the
// most recent window.
let lastSweepAt = 0;

function sweepExpiredBuckets(now: number): void {
  if (now - lastSweepAt < RATE_LIMIT_WINDOW_MS) return;
  lastSweepAt = now;
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt < now) {
      rateBuckets.delete(key);
    }
  }
}

function getClientIp(req: NextRequest): string {
  // Standard reverse-proxy headers, in priority order. Fall back to a
  // sentinel so the limit still applies (just shared across all
  // direct-connect callers, which only happens in dev).
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

function rateLimitOk(ip: string): boolean {
  const now = Date.now();
  sweepExpiredBuckets(now);
  const bucket = rateBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX) return false;
  bucket.count += 1;
  return true;
}

// ─── handler ────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest): Promise<NextResponse> {
  const ip = getClientIp(req);
  if (!rateLimitOk(ip)) {
    return NextResponse.json(
      { error: "rate_limited", detail: "too many requests; try again later" },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = ResendBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_request", detail: parsed.error.message },
      { status: 400 }
    );
  }
  const { email } = parsed.data;

  // Look up the most-recent non-revoked license for this email.
  // findByEmail returns ordered by issued_at DESC, so [0] is the
  // current active license if any.
  const mgr = getLicenseManager();
  const matches = mgr.findByEmail(email);
  const active = matches.find((row) => row.revokedAt === null) ?? null;

  // Privacy: ALWAYS return 200 with the same shape, regardless of
  // whether we found a license. Don't leak existence to drive-by
  // enumeration. The actual send happens out-of-band below.
  const okResponse = NextResponse.json({ ok: true });

  if (!active) {
    // No license for this email (or all revoked). Log so legitimate
    // support tickets where the customer says "I emailed and nothing
    // came" can be debugged from the server logs.
    console.warn(
      `[license-resend] no active license for ${maskEmail(email)} from ip=${maskIp(ip)}`
    );
    return okResponse;
  }

  // Re-derive the original token. The wire format is deterministic
  // (canonical CBOR + Ed25519 over the exact payload) — same payload
  // bytes + same key = byte-identical token. So we don't need the
  // original; we re-sign from the audit row.
  const payload: LicensePayload = {
    id: active.id,
    cust: active.stripeCustomerId,
    iat: active.issuedAt,
    tier: "lifetime",
    updates_until: active.updatesUntil,
    ck: active.checkoutSessionId,
  };

  // CRITICAL: every code path from here on must return `okResponse`.
  // Surfacing a 5xx for "we tried to email a real customer and
  // failed" while returning 200 for "no such customer" makes the
  // status code itself a customer-enumeration oracle. Log loudly
  // for operator alerting; respond identically to the public.
  let token: string;
  try {
    token = await signLicensePayload(payload);
  } catch (err) {
    console.error("[license-resend] sign failed (operator must investigate):", err);
    return okResponse;
  }

  // Sanity check: the regenerated token should match the original
  // exactly. If the token_last8 disagrees, something has drifted
  // (key rotated, payload schema changed, CBOR canonicalization
  // bug). Refuse to send a token that doesn't match the audit row.
  if (token.slice(-8) !== active.tokenLast8) {
    console.error(
      `[license-resend] regenerated token last8 mismatch for license=${active.id} ` +
        `(got=${token.slice(-8)}, expected=${active.tokenLast8}) — operator must investigate`
    );
    return okResponse;
  }

  try {
    await sendLicenseEmail({
      to: email,
      customerName: null, // not stored — purchase email had it but we don't keep
      token,
      updatesUntil: active.updatesUntil,
    });
  } catch (err) {
    if (err instanceof LicenseEmailConfigError) {
      console.error("[license-resend] email config error (operator must investigate):", err);
    } else {
      console.error("[license-resend] email send failed:", err);
    }
    // Either way, fall through to okResponse — see the comment above
    // about not leaking customer existence via status code variance.
  }

  return okResponse;
}

// ─── log redaction ──────────────────────────────────────────────────────────
//
// Don't log raw email addresses or IPs in plain form — even server
// logs end up in shared dashboards. Mask the local part of email and
// the last octet of an IPv4 / last hextet of an IPv6.

function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at);
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}***${domain}`;
}

function maskIp(ip: string): string {
  if (ip.includes(":")) {
    const parts = ip.split(":");
    parts[parts.length - 1] = "*";
    return parts.join(":");
  }
  const parts = ip.split(".");
  if (parts.length === 4) {
    parts[3] = "*";
    return parts.join(".");
  }
  return "***";
}

// Test helper — clear rate-limit state between cases.
export function __resetResendRateLimitForTests(): void {
  rateBuckets.clear();
  lastSweepAt = 0;
}
