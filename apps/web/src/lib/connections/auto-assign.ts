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
 * - Only unassigned or stale tiers are filled. A tier is stale when its
 *   `connectionId` names a connection that is missing or disabled; a tier on
 *   an enabled connection is kept.
 * - `roles` are never touched — roles follow their tier via ROLE_TO_TIER.
 * - Each tier picks from the connection's `availableModels`: fast prefers
 *   "haiku", then a "mini" or "flash" model ("mini" only as its own
 *   token, separated by `-`, `.`, `_`, `:` or `/`, so "gemini-*" never counts); smart and
 *   creative prefer "sonnet"; else the first model. No models → nothing to
 *   assign.
 */

import type { Connection, TierName, TierRoleAssignment } from "@mythxengine/agents/config";
import { TIER_NAMES } from "@mythxengine/types";

/**
 * "mini" as a whole token, delimited by `-`, `.`, `_`, `:` or `/` or the ends
 * of the id ("gpt-4o-mini", "o4-mini", "gpt-4.1-mini-2025", "o3_mini",
 * "gpt-4o-mini:free", "openai/gpt-4o-mini"), never as a substring — "gemini"
 * ends in "mini".
 */
const MINI_TOKEN = /(?:^|[-._:/])mini(?:[-._:/]|$)/;

/** Patterns tried in order, per tier, against lowercased model ids. */
const TIER_MODEL_PREFERENCES: Readonly<Record<TierName, readonly (readonly RegExp[])[]>> = {
  fast: [[/haiku/], [MINI_TOKEN, /flash/]],
  smart: [[/sonnet/]],
  creative: [[/sonnet/]],
};

function pickModelForTier(tier: TierName, models: readonly string[]): string | undefined {
  for (const patterns of TIER_MODEL_PREFERENCES[tier]) {
    const match = models.find((id) => {
      const lower = id.toLowerCase();
      return patterns.some((pattern) => pattern.test(lower));
    });
    if (match) return match;
  }
  return models[0];
}

/**
 * Returns an assignment with every unassigned or stale tier (pointing at a
 * missing or disabled connection) filled from the sole enabled connection,
 * or `null` when there is nothing to change.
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
    // Kept only while it points at the (sole) enabled connection.
    if (tiers[tier]?.connectionId === sole.id) continue;
    const modelId = pickModelForTier(tier, sole.availableModels);
    if (!modelId) continue;
    tiers[tier] = { connectionId: sole.id, modelId };
    changed = true;
  }
  if (!changed) return null;

  return { ...assignment, tiers };
}
