/**
 * Active Tools Selector
 *
 * Selects a subset of tools based on game phase to keep the active tool list
 * a tight hot set (about 30 tools per gameplay phase). Fewer tools = fewer spurious
 * tool calls, a smaller request payload, and — because the exploration set used
 * to be ~50 tools / ~12.3K tokens of JSON schema, about 57% of the cached
 * prefix — a much cheaper cached prefix per step (#907 lever 2).
 *
 * Design rules:
 * - No individual get_* lookup tools during gameplay — use quick_research /
 *   batch_lookup (both in CORE) instead. get_* returns full JSON blobs;
 *   quick_research returns compact markdown summaries. Runtime reads the per-turn
 *   system-prompt snapshot already carries (active clocks, relationships, leads,
 *   roster) are dropped for the same reason: the GM reads them from the prompt,
 *   not a tool.
 * - No "research assist" tools that encourage the GM to call multiple lookups
 *   before acting (analyze_scene, suggest_scene_cut, get_encounter_suggestions,
 *   personalize_content, generate_engagement_hooks, etc.).
 * - Low-frequency mutators (the #907 drive's long tail: generate_encounter,
 *   generate_portrait, upgrade_inventory, add_npc,
 *   the AI-player turn pair, …) are dropped from the per-step set. A dropped
 *   capability is still reachable: the GM pulls detail through quick_research /
 *   batch_lookup, or loads the relevant playbook with load_skill (both in
 *   CORE).
 * - The frame executor keys the active set on the CURRENT phase, recomputed
 *   from session state on every step: session.combat?.active → the combat set,
 *   else the exploration set (see executor.ts `resolveActiveToolNames`). While
 *   the phase is unchanged the returned list is byte-identical step to step
 *   (same names, same order), so the Anthropic tool-prefix cache holds for the
 *   whole run of same-phase steps. A mid-turn start_combat / end_combat flips
 *   the phase and costs one tools-prefix cache miss — accepted, transitions are
 *   rare. The executor still REGISTERS the bounded exploration∪combat union
 *   with the transport (getToolDefinitionsForPhases) so a mid-turn transition's
 *   new-phase names already validate and dispatch; only what is advertised to
 *   the model each step narrows to the current phase.
 * - Each phase only includes tools the GM actually needs mid-turn.
 */

import type { ToolSet } from "ai";
import type { FitdConfig } from "@mythxengine/types";

/**
 * Game phases that determine which tools are active
 */
export type GamePhase = "exploration" | "combat" | "dialogue" | "world-gen";

/**
 * Tool names always available regardless of phase.
 */
const CORE_TOOLS = [
  // The frame's action bar producer (#577). Core rather than
  // phase-scoped: every scene type wants affordances, and the
  // executor maps its output onto `frame.actions` regardless.
  "suggest_actions",
  // Dice
  "roll_dice",
  "roll_test",
  // Session memory. `search_notes` dropped from the hot set (#907): a
  // mid-turn note read is rare, and the GM carries recent beats through
  // the replayed frame history. `add_note` stays — the frame prompt
  // instructs recording state changes through it.
  "add_note",
  // Character — intent-named state mutators (PR #389/#XYZ replaced
  // the kitchen-sink `update_character` with these). For combat-only
  // condition application use `add_combat_condition` so combat
  // effects (advantage/disadvantage, modifiers) are picked up.
  // `list_characters` dropped from the hot set (#907): the party roster
  // is injected into the per-turn system-prompt snapshot; `get_character`
  // stays for per-character detail.
  "get_character",
  "heal_character",
  "damage_character",
  "apply_condition",
  "remove_condition",
  // Lookup — use these instead of individual get_* tools. These two are
  // the escape hatch for every dropped read: the GM reaches any world
  // entity through them rather than a per-entity get_* tool.
  "quick_research",
  "batch_lookup",
  // Rulebook lookup — on-demand engine-mechanic detail (roll-under math,
  // conditions catalog, trauma details, damage formula, world-overrides).
  // Cheap (~1ms, no LLM call). Agent calls this when it needs depth the
  // system prompt doesn't carry.
  "lookup_rule",
  // Director state-tracking. `update_companion_state`: the companion-state
  // slab of the system prompt (system-prompt-state.ts) instructs calling it
  // when a loyalty trigger fires or loyalty/opinions shift, and RESOLVE
  // offers it — dropping it makes that instruction dead text.
  // `update_pacing_state`: a BOOKKEEPING_TOOLS entry, so RESOLVE never offers
  // it (frames/executor.ts filters it out); it stays here because BOOKKEEP
  // offers its tools only from the definitions registered from this active
  // set (getToolDefinitionsForPhases → bookkeepOver in api-sdk-turn.ts).
  // Without it here, BOOKKEEP can never record the turn's pacing. Dropping
  // these from the hot set was reverted in #907.
  "update_companion_state",
  "update_pacing_state",
  // Skill loader — must be in CORE so the agent can satisfy
  // `requireSkill` gate denials in the same multi-step loop. Without
  // this, a denial like "load engine-flows first" would dead-end the
  // turn because the model couldn't make the corrective call. It is also
  // the escape hatch for any dropped guidance: load the matching playbook
  // (combat-runner, engine-flows, companion-intelligence, …) on demand.
  "load_skill",
] as const;

/**
 * Phase-specific tool sets.
 * Kept intentionally small — each tool here should be called multiple times
 * per session, not once on startup.
 */
const PHASE_TOOLS: Record<GamePhase, readonly string[]> = {
  // Exploration hot set — the scene-band openers, movement/time, the
  // common clock + stress mutators, and the economy/inventory the GM
  // reaches for mid-scene. Everything the #907 drive showed as long-tail
  // (generate_encounter, generate_portrait, upgrade_inventory, add_npc,
  // the AI-player turn pair) and
  // every runtime read already carried by the per-turn prompt snapshot
  // (get_available_leads, reveal_lead, get_active_clocks,
  // start_situation_clock, the relationship get/update trio, add_item,
  // remove_item) are dropped. `frame_scene` stays restricted to the
  // scene_framer subagent (coordinator pattern, #527).
  exploration: [
    // Scene-band openers — the frame loop's executor maps these tool
    // outputs onto dialogue/shop/combat/rest bands; without them in the
    // exploration phase the bands are unreachable (start_combat used
    // to live only in the combat phase: a can't-start-combat-unless-
    // combat-is-active deadlock found in the 2026-06-10 playtest).
    "start_combat",
    "start_dialogue",
    "browse_shop",
    "take_rest",
    // Economy — buy from an open shop, sell a carried item back to it (the
    // shop offers a sell action; the engine-flows playbook routes it through
    // `sell_item`). modify_gold is the only direct gold mutator (rewards,
    // bribes, fines) and the canonical engine-flows gate demonstrator the
    // executor/golden suites exercise.
    "buy_item",
    "sell_item",
    "modify_gold",
    // Inventory — consume a carried item. (add/remove/equip/transfer/list
    // are long-tail and dropped; loot lands through buy_item or narration.)
    "use_item",
    // Clocks — advance on partial/failure, reveal a hidden one the moment
    // narration surfaces it. Both are instructed by the frame prompt.
    "tick_clock",
    "reveal_clock",
    // Time
    "advance_time",
    // Location pointer — the frame prompt instructs calling this on scene
    // moves; it was previously in NO list, so mid-session location
    // transitions silently never updated the HUD pointer
    // (frame-loop audit 2026-06-10).
    "set_party_location",
    // FitD stress meta (#929: core mechanics, not long-tail). The spends
    // the player drives after a bad roll, and flashback (the frame's
    // flashback chip, #893) — all gated off in a world without stress
    // spends, see STRESS_SPEND_TOOLS. adjust_stress is the overflow path
    // the roll results name ("adjust_stress with `ability` applies it");
    // recover_stress is downtime relief outside a rest (take_rest covers
    // rest recovery).
    "push_roll",
    "resist_consequence",
    "flashback",
    "adjust_stress",
    "recover_stress",
  ],

  // Combat hot set — the eight combat-core tools plus time, the common
  // clock tick, and the FitD stress meta. Battle-art portraits, the
  // AI-player turn pair, the clock reads, and mid-fight inventory churn are
  // dropped as long-tail (#907). recover_stress is downtime, not a fight.
  combat: [
    // Combat core
    "start_combat",
    "roll_initiative",
    "attack",
    "apply_damage",
    "add_combat_condition",
    "next_turn",
    "end_combat",
    "get_combat_state",
    // Clocks (tick on partial/failure)
    "tick_clock",
    // Time (a fight still burns minutes)
    "advance_time",
    // FitD stress meta: the spends, flashback, and the overflow path
    "push_roll",
    "resist_consequence",
    "flashback",
    "adjust_stress",
  ],

  // Dialogue hot set — conversation plus the transitions a scene can take
  // out of it (combat, shop, buy/sell), movement/time, and the FitD stress
  // meta. Scene reads live in the prompt snapshot.
  dialogue: [
    "start_combat",
    "start_dialogue",
    "browse_shop",
    "buy_item",
    "sell_item",
    "modify_gold",
    "use_item",
    "set_party_location",
    "advance_time",
    "reveal_clock",
    "push_roll",
    "resist_consequence",
    "flashback",
    "adjust_stress",
  ],

  "world-gen": [
    // Generation
    "generate_world_seed",
    "generate_archetypes",
    "generate_monsters",
    "generate_items",
    "generate_encounters",
    "generate_locations",
    "generate_npcs",
    "generate_narrative",
    "generate_situations",
    "generate_arcs",
    "resume_generation",
    // World pack management
    "save_generation_result",
    "assemble_world_pack",
    "validate_world_pack",
    "export_world_pack",
    "list_world_packs",
    "load_world_pack",
    "delete_world_pack",
    // Image pre-baking
    "generate_world_images",
  ],
};

/**
 * Tools that only spend stress. A world without stress spends
 * (`mechanics.fitd.stressSpends: false`) refuses them at call time, so
 * they're left out of its tool list rather than offered and refused.
 */
const STRESS_SPEND_TOOLS: ReadonlySet<string> = new Set([
  "push_roll",
  "resist_consequence",
  "flashback",
]);

/** The world's switches that shape the tool list. Omitted: every tool stays. */
export type ToolWorld = Pick<FitdConfig, "stressSpends">;

/**
 * Select tools appropriate for the current game phase.
 *
 * @param allTools - Full ToolSet from toAISDKTools()
 * @param phase - Current game phase
 * @param world - The world's FitD switches; tools it can't use are dropped
 * @returns Filtered ToolSet (about 30 tools for a gameplay phase)
 */
export function getActiveTools(allTools: ToolSet, phase: GamePhase, world?: ToolWorld): ToolSet {
  const allowedNames = new Set(getActiveToolNames(phase, world));

  const result: ToolSet = {};
  for (const [name, toolDef] of Object.entries(allTools)) {
    if (allowedNames.has(name)) {
      result[name] = toolDef;
    }
  }
  return result;
}

/**
 * Get tool names active for a given phase (for debugging/logging).
 */
export function getActiveToolNames(phase: GamePhase, world?: ToolWorld): string[] {
  const names = [...CORE_TOOLS, ...PHASE_TOOLS[phase]];
  return world?.stressSpends === false
    ? names.filter((name) => !STRESS_SPEND_TOOLS.has(name))
    : names;
}

/** Select transport-neutral host tool definitions with the same phase policy. */
export function getActiveToolDefinitions<T extends { name: string }>(
  allTools: readonly T[],
  phase: GamePhase,
  world?: ToolWorld
): T[] {
  const allowedNames = new Set(getActiveToolNames(phase, world));
  return allTools.filter((definition) => allowedNames.has(definition.name));
}

/** Select the bounded union needed when a host may move between phases. */
export function getToolDefinitionsForPhases<T extends { name: string }>(
  allTools: readonly T[],
  phases: readonly GamePhase[],
  world?: ToolWorld
): T[] {
  const allowedNames = new Set(phases.flatMap((phase) => getActiveToolNames(phase, world)));
  return allTools.filter((definition) => allowedNames.has(definition.name));
}
