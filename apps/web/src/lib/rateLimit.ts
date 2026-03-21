interface BucketEntry {
  tokens: number;
  lastRefillAt: Date;
}

const buckets = new Map<string, BucketEntry>();

export function isRateLimited(key: string, maxRequests: number, windowMs: number): boolean {
  const now = new Date();
  const entry = buckets.get(key) ?? { tokens: maxRequests, lastRefillAt: now };

  const elapsedMs = now.getTime() - entry.lastRefillAt.getTime();
  const refillAmount = (elapsedMs / windowMs) * maxRequests;
  entry.tokens = Math.min(maxRequests, entry.tokens + refillAmount);
  entry.lastRefillAt = now;

  if (entry.tokens >= 1) {
    entry.tokens -= 1;
    buckets.set(key, entry);
    return false; // allowed
  }

  buckets.set(key, entry);
  return true; // rate limited
}

export function getRetryAfterSeconds(key: string, maxRequests: number, windowMs: number): number {
  const entry = buckets.get(key);
  if (!entry) return 0;
  return Math.ceil(((1 - entry.tokens) * windowMs) / maxRequests / 1000);
}
