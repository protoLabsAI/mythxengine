/**
 * Stale-probe guard for the per-connection health check.
 *
 * The health-check probe takes time. If the user edits the connection's
 * baseUrl / apiKey / oauthSource while the probe is in flight, the result
 * we get back applies to the *old* identity — applying it to the row
 * after the edit would lie to the user ("✓ 142ms" against an endpoint
 * we never actually probed).
 *
 * Capture the probed identity at probe-start, and only apply the new
 * `health` if the row's current identity still matches. Any mismatch
 * (id missing, kind changed, baseUrl/apiKey/oauthSource edited) drops
 * the probe result silently — the user can re-test against the current
 * fields when ready.
 */

import type {
  Connection,
  ConnectionHealth,
  ConnectionKind,
  OAuthSource,
} from "@mythxengine/agents/config";

export interface ProbedIdentity {
  id: string;
  kind: ConnectionKind;
  baseUrl?: string;
  apiKey?: string;
  oauthSource?: OAuthSource;
}

/**
 * Pull the probe-relevant identity off a Connection. Mirrors the body
 * sent to /api/config/llm/health so the comparison is exact.
 */
export function probedIdentityFor(conn: Connection): ProbedIdentity {
  return {
    id: conn.id,
    kind: conn.kind,
    baseUrl: "baseUrl" in conn ? conn.baseUrl : undefined,
    apiKey: "apiKey" in conn ? conn.apiKey : undefined,
    oauthSource: conn.kind === "anthropic-oauth" ? conn.oauthSource : undefined,
  };
}

/**
 * Returns a new connections list with `health` applied to the row matching
 * `probed.id` IFF the row's current probe-relevant fields are still equal
 * to `probed`. Otherwise returns the input unchanged.
 */
export function applyProbedHealth(
  prev: Connection[],
  probed: ProbedIdentity,
  health: ConnectionHealth
): Connection[] {
  return prev.map((c) => {
    if (c.id !== probed.id) return c;
    const current = probedIdentityFor(c);
    if (
      current.kind !== probed.kind ||
      current.baseUrl !== probed.baseUrl ||
      current.apiKey !== probed.apiKey ||
      current.oauthSource !== probed.oauthSource
    ) {
      // Stale probe — user edited fields mid-flight. Drop silently.
      return c;
    }
    return { ...c, health };
  });
}
