/**
 * Canonical hash of the inputs that drive a /api/generate/start →
 * /api/generate/run pair. Both routes import this so they hash the
 * tuple identically — `start` stamps the hash on the new pack row,
 * `run` validates incoming inputs against the stored hash for
 * unlicensed callers (the demo regen-lockdown half of the paywall).
 *
 * Lives in /lib (not the route file) because Next.js's app-router
 * typegen rejects non-route exports from `route.ts` modules.
 *
 * Sorting the JSON keys makes the encoding stable across object-
 * property insertion order so a retry with the same logical inputs
 * always matches even if the client serialized them differently.
 *
 * See docs/license-system-spec.md §6.
 */

import { createHash } from "crypto";

export interface StartHashableInput {
  campaignSeed: string;
  tier: "small" | "medium" | "large";
  settings?: Record<string, unknown>;
}

/**
 * Recursive canonicalization — sorts object keys at every depth so
 * `JSON.stringify` produces a deterministic encoding regardless of
 * insertion order. Today's `settings` schema is flat with primitive
 * enum values, but the type signature allows nested objects via
 * `Record<string, unknown>`, and a future schema extension could
 * silently introduce hash instability without this. Arrays preserve
 * order (semantically meaningful); primitives and null pass through.
 */
function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(value as Record<string, unknown>).sort()) {
    sorted[k] = canonicalize((value as Record<string, unknown>)[k]);
  }
  return sorted;
}

export function hashStartInput(input: StartHashableInput): string {
  const canonical = JSON.stringify({
    campaignSeed: input.campaignSeed,
    tier: input.tier,
    settings: canonicalize(input.settings ?? {}),
  });
  return createHash("sha256").update(canonical).digest("hex");
}
