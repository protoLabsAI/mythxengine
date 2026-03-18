/**
 * Active Tools Selector
 *
 * Selects a subset of tools based on game phase to reduce token overhead.
 * Ported from apps/web/src/lib/active-tools.ts.
 */

import type { ToolSet } from "ai";

export type ToolPhase = "exploration" | "combat" | "dialogue" | "world-gen";

const CORE_TOOLS = [
  "roll_dice",
  "roll_test",
  "create_session",
  "get_session",
  "list_sessions",
  "add_note",
  "search_notes",
  "create_character",
  "get_character",
  "update_character",
  "list_characters",
  "quick_research",
  "batch_lookup",
  "get_gm_guidance",
] as const;

const PHASE_TOOLS: Record<ToolPhase, readonly string[]> = {
  exploration: [
    "analyze_scene",
    "suggest_scene_cut",
    "frame_scene",
    "generate_encounter",
    "scale_encounter",
    "get_encounter_suggestions",
    "get_available_leads",
    "reveal_lead",
    "search_leads",
    "get_discovered_leads",
    "suggest_lead_opportunity",
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "get_relationship",
    "initialize_relationship",
    "update_relationship",
    "list_relationships",
    "get_npc_disposition",
    "get_time",
    "advance_time",
    "start_investigation",
    "add_evidence",
    "add_hypothesis",
    "get_investigation_status",
    "suggest_investigation_steps",
    "get_unrevealed_clues",
    "reveal_clue",
    "suggest_clue_delivery",
    "personalize_content",
    "generate_engagement_hooks",
    "generate_scene_image",
    "generate_portrait",
    "generate_item_art",
    "browse_shop",
    "buy_item",
    "sell_item",
    "take_rest",
    "start_dialogue",
    "advance_dialogue",
    "get_inventory",
    "add_to_inventory",
    "equip_item",
    "unequip_item",
    "load_world_summary",
    "get_archetype",
    "get_location",
    "get_npc",
    "get_monster",
    "get_item",
    "get_encounter",
  ],

  combat: [
    "start_combat",
    "roll_initiative",
    "attack",
    "apply_damage",
    "add_combat_condition",
    "next_turn",
    "end_combat",
    "get_combat_state",
    "push_roll",
    "resist_consequence",
    "recover_stress",
    "flashback",
    "start_situation_clock",
    "tick_clock",
    "get_active_clocks",
    "check_clock_triggers",
    "get_time",
    "advance_time",
    "generate_scene_image",
    "generate_portrait",
    "get_inventory",
    "use_item",
    "equip_item",
    "unequip_item",
    "get_monster",
    "get_item",
    "get_encounter",
  ],

  dialogue: [
    "start_dialogue",
    "advance_dialogue",
    "get_relationship",
    "initialize_relationship",
    "update_relationship",
    "get_npc_disposition",
    "get_available_leads",
    "reveal_lead",
    "suggest_lead_opportunity",
    "get_unrevealed_clues",
    "reveal_clue",
    "suggest_clue_delivery",
    "personalize_content",
    "treasurify_information",
    "mystify_content",
    "generate_portrait",
    "browse_shop",
    "buy_item",
    "sell_item",
    "get_inventory",
    "get_npc",
    "get_location",
    "get_item",
    "load_world_summary",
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
    "delete_world_pack",
  ],
};

export function getActiveTools(allTools: ToolSet, phase: ToolPhase): ToolSet {
  const allowedNames = new Set<string>([...CORE_TOOLS, ...PHASE_TOOLS[phase]]);
  const result: ToolSet = {};

  for (const [name, toolDef] of Object.entries(allTools)) {
    if (allowedNames.has(name)) {
      result[name] = toolDef;
    }
  }

  return result;
}
