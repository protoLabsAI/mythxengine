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

export function hashStartInput(input: StartHashableInput): string {
  const settings = input.settings ?? {};
  const sortedSettings: Record<string, unknown> = {};
  for (const k of Object.keys(settings).sort()) {
    sortedSettings[k] = settings[k];
  }
  const canonical = JSON.stringify({
    campaignSeed: input.campaignSeed,
    tier: input.tier,
    settings: sortedSettings,
  });
  return createHash("sha256").update(canonical).digest("hex");
}
