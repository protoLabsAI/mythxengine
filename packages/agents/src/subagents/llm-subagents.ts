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

export const GM_RESEARCHER_TOOLS = [
  "get_location",
  "get_npc",
  "get_monster",
  "get_situation",
  "get_arc",
  "search_leads",
  "get_relationship",
  "search_notes",
  "get_unrevealed_clues",
] as const;

export const PLAYER_RESEARCHER_TOOLS = [
  "get_location",
  "get_npc",
  "get_discovered_leads",
  "search_notes",
  "get_relationship",
] as const;

export const DEEP_ROLEPLAY_TOOLS = [
  "get_npc",
  "get_relationship",
  "personalize_content",
] as const;

export const AI_PLAYER_TOOLS = [
  "get_character",
  "get_ai_player_context",
  "roll_dice",
  "roll_test",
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
    model: "anthropic:claude-haiku-4-5-latest",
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
    model: "anthropic:claude-haiku-4-5-latest",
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
    model: "anthropic:claude-sonnet-4-5-latest",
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
    model: "anthropic:claude-sonnet-4-5-latest",
  };
}
