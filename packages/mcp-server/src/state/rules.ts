/**
 * Rules Context Loading
 *
 * Resolves a session's rules from its world pack. Caching and freshness
 * live in the shared resolver: a pack whose `rules` change (here or in
 * another process) takes effect on the next call, without a restart.
 */

import { createWorldRulesResolver } from "@mythxengine/tools";
import { worldPackManager } from "./worldpacks.js";

/**
 * Get the rules context for a session: its world pack's rules, or the
 * default rules when it has no world pack.
 */
export const getRulesForSession = createWorldRulesResolver(worldPackManager);
