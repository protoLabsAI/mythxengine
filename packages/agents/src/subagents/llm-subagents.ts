/**
 * LLM Subagent Definitions
 *
 * SubAgent objects for the deepagents SDK.
 * Specialized subagents for research, roleplay, and AI companion control.
 *
 * Prompts are loaded from @mythxengine/prompts for Langfuse tracking.
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import type { SubAgent } from "deepagents";
import { getRawPrompt, PromptName } from "@mythxengine/prompts";
import { resolveModelString } from "../config/llm-config.js";

/**
 * RPG SubAgent type - SubAgent with DynamicStructuredTool array
 */
export type RPGSubAgent = SubAgent & {
  tools: DynamicStructuredTool[];
};

/**
 * Filter tools by name
 *
 * @param tools - Array of DynamicStructuredTools
 * @param allowedNames - Tool names to include
 * @returns Filtered array of tools
 */
export function filterToolsByName(
  tools: DynamicStructuredTool[],
  allowedNames: readonly string[]
): DynamicStructuredTool[] {
  const nameSet = new Set(allowedNames);
  return tools.filter((t) => nameSet.has(t.name));
}

// ============================================================================
// Tool Name Lists (for filtering shared tools)
// ============================================================================

/**
 * Tool Lists for Subagents
 *
 * Available shared tools (from @mythxengine/tools):
 *   - Dice: roll_dice, roll_test, roll_custom_test
 *   - Sessions: list_sessions, create_session, load_session
 *   - World: list_world_packs, load_world_summary
 *   - World lookup: get_location, get_npc, get_monster, get_archetype,
 *       get_situation, get_arc, get_item, get_encounter, get_condition, get_faction
 *   - Characters: get_character, create_character, update_character, list_characters
 *   - Time: get_time, advance_time
 *   - Notes: add_note, search_notes
 *   - Combat: start_combat, roll_initiative, attack, apply_damage,
 *       add_combat_condition, next_turn, end_combat, get_combat_state
 *   - Turns: start_turns, get_current_turn, advance_turn, end_turns,
 *       request_player_input, submit_player_action, get_ai_player_context,
 *       submit_ai_player_action
 *   - Clocks: start_situation_clock, tick_clock, get_active_clocks,
 *       pause_clock, resume_clock, check_clock_triggers
 *   - Leads: get_available_leads, reveal_lead, search_leads,
 *       get_discovered_leads, suggest_lead_opportunity
 *   - Relationships: get_relationship, initialize_relationship,
 *       update_relationship, list_relationships, get_npc_disposition
 */

export const PLAYER_RESEARCHER_TOOLS = [
  "load_world_summary",
  // World lookups (player-safe details only)
  "get_location",
  "get_npc",
  "get_archetype",
  "get_item",
  // Session state
  "search_notes",
  "list_characters",
  "get_character",
  // Leads (discovered only - player-safe)
  "get_discovered_leads",
  // Relationships (player-visible)
  "get_relationship",
] as const;

export const DEEP_ROLEPLAY_TOOLS = [
  "load_world_summary",
  // NPC details for dramatic performance
  "get_npc",
  "get_location",
  "get_situation",
  // Relationship for party history
  "get_relationship",
  // Session notes for context
  "search_notes",
] as const;

export const AI_PLAYER_TOOLS = [
  // Dice tools
  "roll_dice",
  "roll_test",
  // Character tools
  "get_character",
  "list_characters",
  // AI player context (critical for decision making)
  "get_ai_player_context",
  // Combat state (for combat awareness)
  "get_combat_state",
  // Submit action
  "submit_ai_player_action",
] as const;

/**
 * Coordinator-only tools
 *
 * The coordinator receives sessionId and worldPackId from the frontend context.
 * It should NOT discover or list sessions/worlds - it uses what it's given.
 *
 * Tool access pattern:
 * - World pack: READ-ONLY (lookup via load_world_summary + entity lookups)
 * - Session: READ-WRITE (state management via tools)
 * - Dice: Available for all rolls
 * - Characters: Full CRUD operations
 * - Time: Time tracking and advancement
 * - Notes: Session note management
 * - Combat: Full combat management
 * - Turns: Turn coordination for multi-player
 * - Clocks: Situation clock management
 * - Leads: Clue/lead revelation
 * - Relationships: NPC relationship tracking
 * - Research: Deterministic lookups (quick_research, batch_lookup)
 *
 * NOTE: These must match tools in @mythxengine/tools allSharedTools.
 */
export const COORDINATOR_TOOLS = [
  // Session: read current state (session ID is provided by context)
  "load_session",
  // World pack: summary and key entity lookups
  "load_world_summary",
  "get_archetype",
  "get_location",
  "get_npc",
  "get_monster",
  "get_encounter",
  // Deterministic research (no LLM calls, ~5ms per lookup)
  "quick_research",
  "batch_lookup",
  // Dice (needed for all rolls)
  "roll_dice",
  "roll_test",
  // Character tools (full CRUD)
  "get_character",
  "create_character",
  "update_character",
  "list_characters",
  // Time tools
  "get_time",
  "advance_time",
  // Note tools
  "add_note",
  "search_notes",
  // Combat tools
  "start_combat",
  "roll_initiative",
  "attack",
  "apply_damage",
  "add_combat_condition",
  "next_turn",
  "end_combat",
  "get_combat_state",
  // Turn coordination tools
  "start_turns",
  "get_current_turn",
  "advance_turn",
  "end_turns",
  "submit_player_action",
  "submit_ai_player_action",
  // Clock tools
  "start_situation_clock",
  "tick_clock",
  "get_active_clocks",
  // Lead tools
  "reveal_lead",
  // Relationship tools
  "update_relationship",
  // Stage control and interrupt tools removed — replaced by
  // AI SDK client-side interactive tools (showDialogue, showShop,
  // requestCombatAction, etc.).
  // Stress tools
  "get_stress",
  "push_roll",
  "resist_consequence",
  "recover_stress",
  "flashback",
  // Inventory tools
  "list_inventory",
  "add_item",
  "remove_item",
  "modify_gold",
  "equip_item",
  "unequip_item",
  "use_item",
  "upgrade_inventory",
  "transfer_item",
  // Engine flow tools (shop, rest, dialogue)
  "browse_shop",
  "buy_item",
  "sell_item",
  "take_rest",
  "start_dialogue",
  "advance_dialogue",
] as const;

// ============================================================================
// SubAgent Factory Functions
// ============================================================================

/**
 * Create Player Researcher subagent
 * Player-safe lookups - no spoilers or hidden information
 */
export async function createPlayerResearcherSubagent(
  tools: DynamicStructuredTool[]
): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.PlayerResearcher);
  return {
    name: "player-researcher",
    description: "Player-safe lookups - no spoilers or hidden information",
    systemPrompt,
    tools,
    model: resolveModelString("player-researcher"),
  };
}

/**
 * Create Deep Roleplay subagent
 * Method actor for pivotal NPC moments requiring dramatic performance
 */
export async function createDeepRoleplaySubagent(
  tools: DynamicStructuredTool[]
): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.DeepRoleplay);
  return {
    name: "deep-roleplay",
    description: "Pivotal NPC moments requiring dramatic performance",
    systemPrompt,
    tools,
    model: resolveModelString("deep-roleplay"),
  };
}

/**
 * Create AI Player subagent
 * AI companion character decision making
 */
export async function createAiPlayerSubagent(tools: DynamicStructuredTool[]): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.AiPlayer);
  return {
    name: "ai-player",
    description: "AI companion character decision making",
    systemPrompt,
    tools,
    model: resolveModelString("ai-player"),
  };
}
