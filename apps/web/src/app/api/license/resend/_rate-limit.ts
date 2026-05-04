/**
 * Module-level rate-limit state for the resend route.
 *
 * Extracted into its own module so tests can import and reset this
 * state without exporting a test helper from the route file itself —
 * Next.js's route type checker rejects any export that isn't a HTTP
 * method handler or one of the few allowed config exports.
 */

export interface RateBucket {
  count: number;
  resetAt: number;
}

export const RATE_LIMIT_MAX = 5;
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

export const rateBuckets = new Map<string, RateBucket>();
export let lastSweepAt = 0;

export function sweepExpiredBuckets(now: number): void {
  if (now - lastSweepAt < RATE_LIMIT_WINDOW_MS) return;
  lastSweepAt = now;
  for (const [key, bucket] of rateBuckets) {
    if (bucket.resetAt < now) {
      rateBuckets.delete(key);
    }
  }
}

export function rateLimitOk(ip: string): boolean {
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

// ─── test helpers ───────────────────────────────────────────────────────────

export function __resetResendRateLimitForTests(): void {
  rateBuckets.clear();
  lastSweepAt = 0;
}
