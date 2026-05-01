/**
 * Content Generator Subagent
 *
 * Generates RPG content (archetypes, monsters, items, etc.) for world building.
 * Used by the world-gen orchestration agent to parallelize content generation.
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import { getRawPrompt, PromptName } from "@mythxengine/prompts";
import type { RPGSubAgent } from "./llm-subagents.js";
import { resolveModelString } from "../config/llm-config.js";

/**
 * Tool names for the content generator subagent
 *
 * These match the shared tools from @mythxengine/tools/generation
 */
export const CONTENT_GENERATOR_TOOLS = [
  // Content generation tools
  "generate_archetypes",
  "generate_monsters",
  "generate_items",
  "generate_encounters",
  "generate_locations",
  "generate_npcs",
  "generate_narrative",
  "generate_situations",
  "generate_arcs",
  // Result saving
  "save_generation_result",
] as const;

/**
 * Create Content Generator subagent
 *
 * Handles the full prompt-execute-save cycle for generating
 * one specific type of content.
 *
 * @param tools - DynamicStructuredTool array (filtered from allSharedTools)
 */
export async function createContentGeneratorSubagent(
  tools: DynamicStructuredTool[]
): Promise<RPGSubAgent> {
  const systemPrompt = await getRawPrompt(PromptName.ContentGenerator);
  return {
    name: "content-generator",
    description:
      "Generates RPG content (archetypes, monsters, items, locations, npcs, narrative, situations, arcs)",
    systemPrompt,
    tools,
    model: resolveModelString("world-generator"),
  };
}
