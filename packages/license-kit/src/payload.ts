/**
 * Payload validation — shared between sign and verify so both ends of
 * the wire enforce identical invariants.
 *
 * Without this shared helper the asymmetry was a real risk: verify
 * caught bad payloads but sign would happily mint a token with bad
 * date strings (or other malformed fields) that later failed at
 * verification time. Now both paths use the same `assertValidPayload`
 * before encoding / after decoding so a bad payload is rejected at
 * the source, not silently round-tripped.
 */

import { LicenseError, type LicensePayload } from "./types.js";

/**
 * Throws `LicenseError("BAD_PAYLOAD", ...)` if `raw` doesn't match
 * the LicensePayload contract. Returns the typed payload on success.
 *
 * Validation rules:
 * - Object, not null
 * - Required string fields: id, cust, iat, tier, updates_until, ck
 * - tier must be the literal "lifetime"
 * - iat + updates_until must be Date.parse-able strings
 *
 * The date check matters because `new Date("garbage").getTime()`
 * returns NaN, and `NaN > x` is always false. A token with a bad
 * `updates_until` would silently look "not expired" forever — fail
 * fast at the boundary instead.
 */
export function assertValidPayload(raw: unknown): LicensePayload {
  if (typeof raw !== "object" || raw === null) {
    throw new LicenseError("BAD_PAYLOAD", "payload is not an object");
  }
  const r = raw as Record<string, unknown>;
  for (const field of ["id", "cust", "iat", "tier", "updates_until", "ck"] as const) {
    if (typeof r[field] !== "string") {
      throw new LicenseError("BAD_PAYLOAD", `field "${field}" missing or not a string`);
    }
  }
  if (r.tier !== "lifetime") {
    throw new LicenseError("BAD_PAYLOAD", `unknown tier: ${String(r.tier)}`);
  }
  for (const field of ["iat", "updates_until"] as const) {
    if (Number.isNaN(Date.parse(r[field] as string))) {
      throw new LicenseError("BAD_PAYLOAD", `field "${field}" is not a parseable date`);
    }
  }
  return {
    id: r.id as string,
    cust: r.cust as string,
    iat: r.iat as string,
    tier: "lifetime",
    updates_until: r.updates_until as string,
    ck: r.ck as string,
  };
}
