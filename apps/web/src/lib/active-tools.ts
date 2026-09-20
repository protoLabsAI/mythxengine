/**
 * Active Tools Selector
 *
 * Selects a subset of tools based on game phase to keep the active tool list
 * small (~30-40 tools including client tools). Fewer tools = fewer spurious
 * tool calls, smaller request payload, faster responses.
 *
 * Design rules:
 * - No individual get_* lookup tools during gameplay — use quick_research /
 *   batch_lookup (already in CORE) instead. get_* returns full JSON blobs;
 *   quick_research returns compact markdown summaries.
 * - No "research assist" tools that encourage the GM to call multiple lookups
 *   before acting (analyze_scene, suggest_scene_cut, get_encounter_suggestions,
 *   personalize_content, generate_engagement_hooks, etc.).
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
  // Session
  "add_note",
  "search_notes",
  // Character — intent-named state mutators (PR #389/#XYZ replaced
  // the kitchen-sink `update_character` with these). For combat-only
  // condition application use `add_combat_condition` so combat
  // effects (advantage/disadvantage, modifiers) are picked up.
  "get_character",
  "list_characters",
  "heal_character",
  "damage_character",
  "apply_condition",
  "remove_condition",
  // Lookup — use these instead of individual get_* tools
  "quick_research",
  "batch_lookup",
  // Rulebook lookup — on-demand engine-mechanic detail (roll-under math,
  // conditions catalog, trauma details, damage formula, world-overrides).
  // Cheap (~1ms, no LLM call). Agent calls this when it needs depth the
  // system prompt doesn't carry.
  "lookup_rule",
  // GM guidance
  "get_gm_guidance",
  // Director state-tracking — pair with the inline PC internal-state and
  // narrative pacing sections that buildSystemPrompt injects. The system
  // prompt instructs the model to call these after meaningful beats; if
  // they're missing from the active set the instructions are dead text.
  "update_companion_state",
  "update_pacing_state",
  // Skill loader — must be in CORE so the agent can satisfy
  // `requireSkill` gate denials in the same multi-step loop. Without
  // this, a denial like "load engine-flows first" would dead-end the
  // turn because the model couldn't make the corrective call.
  "load_skill",
] as const;

/**
 * Phase-specific tool sets.
 * Kept intentionally small — each tool here should be called multiple times
 * per session, not once on startup.
 */
const PHASE_TOOLS: Record<GamePhase, readonly string[]> = {
  exploration: [
    // `frame_scene` deliberately NOT here — it's restricted to the
    // scene_framer subagent so scene transitions go through the
    // focused worker. cc-2.18 coordinator pattern: workers have tools
    // the coordinator doesn't, so dispatch is the only path. With
    // frame_scene available to the orchestrator, dispatch_subagent
    // had no economic reason to fire (live harness #527 confirmed:
    // 0 dispatches across 57 turns). Dispatching now wins because
    // it's the only way to render a scene card.
    // Scene-band openers — the frame loop's executor maps these tool
    // outputs onto dialogue/shop/combat bands; without them in the
    // exploration phase the bands are unreachable (start_combat used
    // to live only in the combat phase: a can't-start-combat-unless-
    // combat-is-active deadlock found in the 2026-06-10 playtest).
    "start_combat",
    "start_dialogue",
    "browse_shop",
    // Shop precondition for default-created characters (string-array
    // equipment) — browse_shop refuses until inventory is itemized.
    "upgrade_inventory",
    // World expansion (session-scoped)
    "add_npc",
    // Encounters
    "generate_encounter",
    // Leads
    "get_available_leads",
    "reveal_lead",
    // Situation clocks
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "reveal_clock",
    // NPC relationships
    "get_relationship",
    "update_relationship",
    "get_npc_disposition",
    // Time
    "advance_time",
    // Location pointer — the prompts (system.md, phase-gameplay.md,
    // scene-transition nudge) all instruct calling this on scene
    // moves; it was previously in NO list, so mid-session location
    // transitions silently never updated the HUD pointer
    // (frame-loop audit 2026-06-10).
    "set_party_location",
    // Images (scene image is inside frame_scene; portrait for new NPCs)
    "generate_portrait",
    // Stress
    "push_roll",
    "resist_consequence",
    "recover_stress",
    "flashback",
    "adjust_stress",
    // Inventory (simple add/remove/use — no equip/transfer/list bloat)
    "add_item",
    "remove_item",
    "use_item",
    // Economy
    "browse_shop",
    "buy_item",
    "sell_item",
    "modify_gold",
    // Rest
    "take_rest",
    // AI companion turn-taking — kept. Pure multiplayer turn
    // coordination (start_turns / advance_turn / request_player_input
    // / submit_player_action) dropped per multiplayer-deferred-
    // indefinitely; the companion-intelligence skill documents this
    // pair as the load-bearing solo-companion path.
    "get_ai_player_context",
    "submit_ai_player_action",
  ],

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
    // Stress
    "push_roll",
    "resist_consequence",
    "recover_stress",
    "flashback",
    "adjust_stress",
    // Clocks (tick on partial/failure)
    "tick_clock",
    "get_active_clocks",
    "check_clock_triggers",
    "reveal_clock",
    // Time
    "advance_time",
    // Images (battle art)
    "generate_portrait",
    // Inventory (item use in combat)
    "add_item",
    "remove_item",
    "use_item",
    // AI companion turn-taking in combat (multiplayer turn
    // coordination dropped — see exploration phase comment).
    "get_ai_player_context",
    "submit_ai_player_action",
  ],

  dialogue: [
    // `frame_scene` deliberately NOT here — see exploration phase
    // comment. Dialogue scenes also flow through scene_framer
    // dispatch.
    // Scene-band openers — the frame loop's executor maps these tool
    // outputs onto dialogue/shop/combat bands; without them in the
    // exploration phase the bands are unreachable (start_combat used
    // to live only in the combat phase: a can't-start-combat-unless-
    // combat-is-active deadlock found in the 2026-06-10 playtest).
    "start_combat",
    "start_dialogue",
    "browse_shop",
    // Shop precondition for default-created characters (string-array
    // equipment) — browse_shop refuses until inventory is itemized.
    "upgrade_inventory",
    // World expansion (session-scoped)
    "add_npc",
    // NPC relationships
    "get_relationship",
    "update_relationship",
    "get_npc_disposition",
    // Leads (dialogue often reveals leads)
    "get_available_leads",
    "reveal_lead",
    // Clocks (dialogue often reveals hidden threats/deadlines)
    "reveal_clock",
    // Location pointer — see exploration phase comment.
    "set_party_location",
    // Images (NPC portrait)
    "generate_portrait",
    // Shop (can transition from dialogue)
    "browse_shop",
    "buy_item",
    "sell_item",
    // Inventory / economy
    "add_item",
    "modify_gold",
    // Stress
    "push_roll",
    "resist_consequence",
    // AI companion turn-taking in dialogue (multiplayer turn
    // coordination dropped — see exploration phase comment).
    "get_ai_player_context",
    "submit_ai_player_action",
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
 * @returns Filtered ToolSet (~30-40 tools including client tools)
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
