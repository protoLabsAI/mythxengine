/**
 * Active Tools Phase Selector
 *
 * Returns a phase-appropriate subset of tool names to use with AI SDK's
 * activeTools parameter in streamText(). This limits per-request tool count
 * and improves model focus for each game phase.
 *
 * Usage with streamText:
 *   const tools = toAISDKTools(allSharedTools, ctx)
 *   const active = activeTools(allSharedTools, phase)
 *   streamText({ tools, activeTools: active, ... })
 */

import type { SharedToolDefinition } from "@rpg-mcp/types";

/** Supported game phases for tool selection */
export type GamePhase =
  | "exploration"
  | "combat"
  | "world-gen"
  | "investigation"
  | "session-management";

/** Tool names available per phase */
const PHASE_TOOL_NAMES: Record<GamePhase, readonly string[]> = {
  exploration: [
    "roll_dice",
    "roll_test",
    "push_roll",
    "resist_consequence",
    "flashback",
    "recover_stress",
    "get_character",
    "list_characters",
    "update_character",
    "get_session",
    "add_note",
    "search_notes",
    "get_time",
    "advance_time",
    "add_deadline",
    "get_gm_guidance",
    "analyze_scene",
    "suggest_scene_cut",
    "frame_scene",
    "quick_research",
    "batch_lookup",
    "get_available_leads",
    "reveal_lead",
    "search_leads",
    "get_discovered_leads",
    "suggest_lead_opportunity",
    "get_relationship",
    "update_relationship",
    "get_npc_disposition",
    "initialize_relationship",
    "list_relationships",
    "get_active_clocks",
    "tick_clock",
    "start_situation_clock",
    "generate_encounter",
    "get_encounter_suggestions",
    "personalize_content",
  ],
  combat: [
    "roll_dice",
    "roll_test",
    "push_roll",
    "resist_consequence",
    "start_combat",
    "roll_initiative",
    "attack",
    "apply_damage",
    "add_combat_condition",
    "next_turn",
    "end_combat",
    "get_combat_state",
    "get_character",
    "update_character",
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "get_gm_guidance",
    "scale_encounter",
  ],
  "world-gen": [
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
    "save_generation_result",
    "assemble_world_pack",
    "validate_world_pack",
    "export_world_pack",
    "list_world_packs",
    "load_world_pack",
    "load_world_summary",
    "start_augmentation",
    "merge_augmentation",
    "expand_location",
    "expand_archetype",
    "expand_npc",
    "expand_monster",
  ],
  investigation: [
    "roll_dice",
    "roll_test",
    "start_investigation",
    "add_evidence",
    "add_hypothesis",
    "test_hypothesis",
    "record_null_result",
    "get_investigation_status",
    "suggest_investigation_steps",
    "update_investigation_status",
    "create_portable_clue",
    "get_unrevealed_clues",
    "reveal_clue",
    "suggest_clue_delivery",
    "import_leads_as_clues",
    "get_available_leads",
    "reveal_lead",
    "search_leads",
    "get_discovered_leads",
    "suggest_lead_opportunity",
    "quick_research",
    "batch_lookup",
    "get_gm_guidance",
    "get_relationship",
  ],
  "session-management": [
    "create_session",
    "get_session",
    "load_session",
    "list_sessions",
    "delete_session",
    "add_note",
    "search_notes",
    "create_character",
    "get_character",
    "list_characters",
    "update_character",
    "delete_character",
    "create_player",
    "get_player",
    "list_players",
    "update_player",
    "delete_player",
    "assign_character",
    "load_world_pack",
    "load_world_summary",
    "list_world_packs",
    "get_time",
    "set_time",
  ],
};

/**
 * Return the tool names for a given game phase, filtered to only include
 * tools that are actually registered in the provided tool list.
 *
 * @param tools - The full list of SharedToolDefinition (e.g. allSharedTools)
 * @param phase - The current game phase
 * @returns Array of tool names to pass to streamText({ activeTools })
 */
export function activeTools(
  tools: SharedToolDefinition[],
  phase: GamePhase
): string[] {
  const registered = new Set(tools.map((t) => t.name));
  return PHASE_TOOL_NAMES[phase].filter((name) => registered.has(name));
}
