/**
 * LLM Subagent Definitions
 *
 * SubAgent objects for the deepagents SDK.
 * Specialized subagents for research, roleplay, and AI companion control.
 *
 * Prompts are loaded from @rpg-mcp/prompts for Langfuse tracking.
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import type { SubAgent } from "deepagents";
import { getRawPrompt, PromptName } from "@rpg-mcp/prompts";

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
 * Available shared tools (from @rpg-mcp/tools):
 *   - Dice: roll_dice, roll_test, roll_custom_test
 *   - Sessions: list_sessions, create_session, load_session
 *   - World: list_world_packs, load_world_summary
 *   - World lookup: get_location, get_npc, get_monster, get_archetype,
 *       get_situation, get_arc, get_item, get_encounter, get_condition, get_faction
 *   - Characters: get_character, create_character, update_character, list_characters
 *   - Time: get_time, advance_time
 *   - Notes: add_note, search_notes
 *
 * Missing tools that need migration (still in MCP server):
 *   - Leads/clues: search_leads, get_discovered_leads, get_unrevealed_clues
 *   - Relationships: get_relationship
 *   - GM guidance: get_gm_guidance
 *   - Combat: start_combat, attack, apply_damage, etc.
 */

export const GM_RESEARCHER_TOOLS = [
  // World pack summary
  "load_world_summary",
  // World entity lookups (full details)
  "get_location",
  "get_npc",
  "get_monster",
  "get_archetype",
  "get_situation",
  "get_arc",
  "get_item",
  "get_encounter",
  "get_condition",
  "get_faction",
  // Session state
  "load_session",
  "list_characters",
  "get_character",
  // Notes (for campaign history)
  "search_notes",
  // These need migration from MCP server:
  // "search_leads", "get_relationship", "get_unrevealed_clues",
] as const;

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
  // These need migration:
  // "get_discovered_leads", "get_relationship",
] as const;

export const DEEP_ROLEPLAY_TOOLS = [
  "load_world_summary",
  // NPC details for dramatic performance
  "get_npc",
  "get_location",
  // These need migration:
  // "get_relationship", "personalize_content",
] as const;

export const AI_PLAYER_TOOLS = [
  // Dice tools
  "roll_dice",
  "roll_test",
  // Character tools
  "get_character",
  "list_characters",
  // These need migration:
  // "get_ai_player_context",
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
 *
 * NOTE: These must match tools in @rpg-mcp/tools allSharedTools.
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
] as const;

// ============================================================================
// SubAgent Factory Functions
// ============================================================================

/**
 * Create GM Researcher subagent
 * Fast lookups for GM decisions - includes secrets and hidden information
 */
export async function createGmResearcherSubagent(
  tools: DynamicStructuredTool[]
): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.GmResearcher);
  return {
    name: "gm-researcher",
    description: "Fast lookups for GM decisions - includes secrets and hidden information",
    systemPrompt,
    tools,
    model: "anthropic:claude-haiku-4-5",
  };
}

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
    model: "anthropic:claude-haiku-4-5",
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
    model: "anthropic:claude-sonnet-4-5",
  };
}

/**
 * Create AI Player subagent
 * AI companion character decision making
 */
export async function createAiPlayerSubagent(
  tools: DynamicStructuredTool[]
): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.AiPlayer);
  return {
    name: "ai-player",
    description: "AI companion character decision making",
    systemPrompt,
    tools,
    model: "anthropic:claude-sonnet-4-5",
  };
}
