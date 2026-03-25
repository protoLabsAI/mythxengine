/**
 * Active Tools Selector
 *
 * Selects a subset of tools based on game phase to reduce token overhead.
 * Each phase includes a core set of always-available tools plus
 * phase-specific tools. This keeps the tool list to ~20-30 tools
 * instead of the full 116+ tool catalog.
 */

import type { ToolSet } from "ai";

/**
 * Game phases that determine which tools are active
 */
export type GamePhase = "exploration" | "combat" | "dialogue" | "world-gen";

/**
 * Tool names that are always available regardless of phase.
 * These cover dice, session management, and character basics.
 */
const CORE_TOOLS = [
  // Dice
  "roll_dice",
  "roll_test",
  // Session
  "create_session",
  "get_session",
  "list_sessions",
  "add_note",
  "search_notes",
  // Character basics
  "create_character",
  "get_character",
  "update_character",
  "list_characters",
  // Lookup
  "quick_research",
  "batch_lookup",
  // GM guidance
  "get_gm_guidance",
] as const;

/**
 * Phase-specific tool sets
 */
const PHASE_TOOLS: Record<GamePhase, readonly string[]> = {
  exploration: [
    // Scene framing
    "analyze_scene",
    "suggest_scene_cut",
    "frame_scene",
    // Encounters
    "generate_encounter",
    "scale_encounter",
    "get_encounter_suggestions",
    // Leads
    "get_available_leads",
    "reveal_lead",
    "search_leads",
    "get_discovered_leads",
    "suggest_lead_opportunity",
    // Clocks
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    // Relationships
    "get_relationship",
    "initialize_relationship",
    "update_relationship",
    "list_relationships",
    "get_npc_disposition",
    // Time
    "get_time",
    "advance_time",
    // Investigation
    "start_investigation",
    "add_evidence",
    "add_hypothesis",
    "get_investigation_status",
    "suggest_investigation_steps",
    // Portable clues
    "get_unrevealed_clues",
    "reveal_clue",
    "suggest_clue_delivery",
    // Engagement
    "personalize_content",
    "generate_engagement_hooks",
    // Image generation
    "generate_scene_image",
    "generate_portrait",
    "generate_item_art",
    // Shop
    "browse_shop",
    "buy_item",
    "sell_item",
    // Rest
    "take_rest",
    // Dialogue
    "start_dialogue",
    "advance_dialogue",
    // Inventory
    "list_inventory",
    "add_item",
    "remove_item",
    "modify_gold",
    "equip_item",
    "unequip_item",
    "use_item",
    "transfer_item",
    // Stress (available outside combat too)
    "push_roll",
    "resist_consequence",
    "recover_stress",
    "flashback",
    "get_stress",
    // World pack lookups
    "load_world_summary",
    "get_archetype",
    "get_location",
    "get_npc",
    "get_monster",
    "get_item",
    "get_encounter",
    // Turn coordination (multiplayer)
    "start_turns",
    "get_current_turn",
    "advance_turn",
    "end_turns",
    "request_player_input",
    "submit_player_action",
    "get_ai_player_context",
    "submit_ai_player_action",
  ],

  combat: [
    // Combat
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
    "get_stress",
    // Clocks (auto-tick on combat)
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "check_clock_triggers",
    // Time
    "get_time",
    "advance_time",
    // Image generation
    "generate_scene_image",
    "generate_portrait",
    // Inventory (for item use in combat)
    "list_inventory",
    "add_item",
    "remove_item",
    "use_item",
    "equip_item",
    "unequip_item",
    // World pack lookups
    "get_monster",
    "get_item",
    "get_encounter",
    // Turn coordination (multiplayer combat)
    "start_turns",
    "get_current_turn",
    "advance_turn",
    "end_turns",
    "request_player_input",
    "submit_player_action",
    "get_ai_player_context",
    "submit_ai_player_action",
  ],

  dialogue: [
    // Dialogue
    "start_dialogue",
    "advance_dialogue",
    // Relationships
    "get_relationship",
    "initialize_relationship",
    "update_relationship",
    "get_npc_disposition",
    // Leads
    "get_available_leads",
    "reveal_lead",
    "suggest_lead_opportunity",
    // Portable clues
    "get_unrevealed_clues",
    "reveal_clue",
    "suggest_clue_delivery",
    // Engagement
    "personalize_content",
    "treasurify_information",
    "mystify_content",
    // Image generation
    "generate_portrait",
    // Shop (can transition to shop from dialogue)
    "browse_shop",
    "buy_item",
    "sell_item",
    // Inventory
    "list_inventory",
    "add_item",
    "modify_gold",
    // World pack lookups
    "get_npc",
    "get_location",
    "get_item",
    "load_world_summary",
  ],

  "world-gen": [
    // Generation tools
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
    // Image pre-baking (run after assemble_world_pack)
    "generate_world_images",
  ],
};

/**
 * Select tools appropriate for the current game phase.
 *
 * Returns a filtered subset of tools containing:
 * - Core tools (always available)
 * - Phase-specific tools
 *
 * @param allTools - The full ToolSet from toAISDKTools()
 * @param phase - The current game phase
 * @returns Filtered ToolSet for the phase
 */
export function getActiveTools(allTools: ToolSet, phase: GamePhase): ToolSet {
  const allowedNames = new Set<string>([...CORE_TOOLS, ...PHASE_TOOLS[phase]]);

  const result: ToolSet = {};

  for (const [name, toolDef] of Object.entries(allTools)) {
    if (allowedNames.has(name)) {
      result[name] = toolDef;
    }
  }

  return result;
}

/**
 * Get the names of tools that would be active for a given phase.
 * Useful for debugging/logging.
 */
export function getActiveToolNames(phase: GamePhase): string[] {
  return [...CORE_TOOLS, ...PHASE_TOOLS[phase]];
}
