/**
 * Sole-connection auto-assignment (#1351).
 *
 * A fresh install often has exactly one model connection (e.g. Claude Code
 * via `anthropic-oauth`) and an empty `{ tiers: {}, roles: {} }` assignment.
 * With no tier assigned, the resolver falls through to the bundled legacy
 * config, which has no key, and the first turn fails. When only one
 * connection could possibly serve a tier, assign it.
 *
 * Rules:
 * - Exactly one ENABLED connection, otherwise nothing happens.
 * - Only unassigned tiers are filled; existing tier assignments are kept.
 * - `roles` are never touched — roles follow their tier via ROLE_TO_TIER.
 * - Each tier picks from the connection's `availableModels`: fast prefers
 *   "haiku", then "mini"/"flash"; smart and creative prefer "sonnet"; else
 *   the first model. No models → nothing to assign.
 */

import type { Connection, TierName, TierRoleAssignment } from "@mythxengine/agents/config";
import { TIER_NAMES } from "@mythxengine/agents/config";

/** Substrings tried in order, per tier, against lowercased model ids. */
const TIER_MODEL_PREFERENCES: Readonly<Record<TierName, readonly (readonly string[])[]>> = {
  fast: [["haiku"], ["mini", "flash"]],
  smart: [["sonnet"]],
  creative: [["sonnet"]],
};

function pickModelForTier(tier: TierName, models: readonly string[]): string | undefined {
  for (const needles of TIER_MODEL_PREFERENCES[tier]) {
    const match = models.find((id) => {
      const lower = id.toLowerCase();
      return needles.some((needle) => lower.includes(needle));
    });
    if (match) return match;
  }
  return models[0];
}

/**
 * Returns an assignment with every unassigned tier filled from the sole
 * enabled connection, or `null` when there is nothing to change.
 */
export function autoAssignSoleConnection(
  connections: readonly Connection[],
  assignment: TierRoleAssignment
): TierRoleAssignment | null {
  const enabled = connections.filter((c) => c.enabled);
  if (enabled.length !== 1) return null;
  const [sole] = enabled;
  if (sole.availableModels.length === 0) return null;

  const tiers: TierRoleAssignment["tiers"] = { ...assignment.tiers };
  let changed = false;
  for (const tier of TIER_NAMES) {
    if (tiers[tier]) continue;
    const modelId = pickModelForTier(tier, sole.availableModels);
    if (!modelId) continue;
    tiers[tier] = { connectionId: sole.id, modelId };
    changed = true;
  }
  if (!changed) return null;

  return { ...assignment, tiers };
}
