/**
 * World rules resolver
 *
 * Resolves a session's rules from its world pack's `rules` block, for
 * every transport (the MCP server and the web app share it).
 *
 * Rules are cached per pack *object*, not per pack id. A world-pack
 * store hands back the same object until the stored pack changes, then a
 * new one, so a changed `rules` block takes effect on the next call with
 * no invalidation step and no restart — including when another process
 * wrote the change.
 *
 * That freshness is the store's half of the contract: a store that serves
 * one cached object for a pack id regardless of what was written (as
 * `FileWorldPackManager.get()` does) makes this cache stale with it.
 * `SqliteWorldPackManager` holds up its end by checking the row's
 * revision on every `get()`.
 */

import type { IWorldPackManager, SessionState } from "@mythxengine/types";
import { createRulesContext, getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";

/**
 * The resolved `RulesContext`, not the looser `IRulesContext` a
 * `GetRulesFunction` promises: a caller that holds the resolver directly
 * (the MCP server's `getRulesForSession`) reads the whole rules block.
 * It still satisfies `GetRulesFunction` wherever a context wants one.
 */
export function createWorldRulesResolver(
  worldPacks: IWorldPackManager
): (session: SessionState) => Promise<RulesContext> {
  const byPack = new WeakMap<object, RulesContext>();

  return async (session) => {
    if (!session.worldPackId) return getDefaultRulesContext();

    const pack = (await worldPacks.get(session.worldPackId)) as { rules?: unknown } | null;
    if (!pack) return getDefaultRulesContext();

    let rules = byPack.get(pack);
    if (!rules) {
      rules = createRulesContext(pack.rules);
      byPack.set(pack, rules);
    }
    return rules;
  };
}
