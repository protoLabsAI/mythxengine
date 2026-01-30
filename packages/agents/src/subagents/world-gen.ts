/**
 * World Generator CompiledSubAgent
 *
 * Parallel StateGraph for world content generation using LangGraph's Send() API.
 * Orchestrates 7 parallel content generators:
 * - archetypes, locations, npcs, monsters, items, encounters, situations
 *
 * Each generator receives the world seed context and produces content
 * that is then assembled into a complete world pack.
 *
 * Flow:
 * 1. Initialize from campaign seed
 * 2. Fan-out to 7 parallel generators via Send()
 * 3. Collect results as they complete
 * 4. Assemble into final world pack
 */

import { Annotation, StateGraph, Send, END } from "@langchain/langgraph";
import { z } from "zod";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";

// ============================================================================
// Input/Output Schemas
// ============================================================================

export const WorldGenInputSchema = z.object({
  sessionId: z.string().describe("Session ID for generation"),
  campaignSeed: z.string().describe("Creative prompt for world generation"),
  tier: z.enum(["small", "medium", "large"]).default("medium").describe("World size tier"),
  packId: z.string().optional().describe("Custom pack ID (default: generated)"),
});

export type WorldGenInput = z.infer<typeof WorldGenInputSchema>;

export interface WorldGenOutput {
  success: boolean;
  packId: string;
  stats: {
    archetypes: number;
    locations: number;
    npcs: number;
    monsters: number;
    items: number;
    encounters: number;
    situations: number;
  };
  errors: string[];
}

// ============================================================================
// World Tier Configuration
// ============================================================================

const TIER_COUNTS = {
  small: { archetypes: 3, locations: 4, npcs: 6, monsters: 8, items: 15, encounters: 8, situations: 4 },
  medium: { archetypes: 4, locations: 6, npcs: 10, monsters: 12, items: 20, encounters: 12, situations: 6 },
  large: { archetypes: 6, locations: 10, npcs: 16, monsters: 20, items: 30, encounters: 18, situations: 10 },
} as const;

// ============================================================================
// State Types
// ============================================================================

interface WorldSeed {
  name: string;
  description: string;
  tone: string;
  themes: string[];
  settings: Record<string, unknown>;
}

interface WorldGenStateFields {
  sessionId: string;
  campaignSeed: string;
  tier: "small" | "medium" | "large";
  packId: string;
  worldSeed: WorldSeed | null;
  archetypes: unknown[];
  locations: unknown[];
  npcs: unknown[];
  monsters: unknown[];
  items: unknown[];
  encounters: unknown[];
  situations: unknown[];
  generatorsCompleted: string[];
  errors: string[];
  worldPack: unknown | null;
  // For content generation node
  generatorType?: string;
  generatorCount?: number;
}

// ============================================================================
// State Annotation
// ============================================================================

const WorldGenState = Annotation.Root({
  sessionId: Annotation<string>,
  campaignSeed: Annotation<string>,
  tier: Annotation<"small" | "medium" | "large">,
  packId: Annotation<string>,
  worldSeed: Annotation<WorldSeed | null>,
  archetypes: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  locations: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  npcs: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  monsters: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  items: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  encounters: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  situations: Annotation<unknown[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  generatorsCompleted: Annotation<string[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  errors: Annotation<string[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),
  worldPack: Annotation<unknown | null>,
  generatorType: Annotation<string | undefined>,
  generatorCount: Annotation<number | undefined>,
});

type WorldGenStateType = typeof WorldGenState.State;

// ============================================================================
// Node Functions
// ============================================================================

/**
 * Generate the world seed from campaign prompt
 */
async function generateSeedNode(
  state: WorldGenStateType,
  config: { configurable?: { model?: BaseChatModel } }
): Promise<Partial<WorldGenStateType>> {
  const model = config.configurable?.model;
  if (!model) {
    return { errors: ["No model configured for world seed generation"] };
  }

  try {
    const prompt = `Generate a world seed for an RPG based on this campaign concept:

${state.campaignSeed}

Respond with JSON in this format:
{
  "name": "World name",
  "description": "2-3 sentence world description",
  "tone": "Overall tone (e.g., dark fantasy, lighthearted adventure)",
  "themes": ["theme1", "theme2", "theme3"],
  "settings": {
    "technologyLevel": "medieval|renaissance|industrial|modern|futuristic",
    "magicLevel": "none|rare|common|high",
    "supernaturalPresence": "subtle|common|pervasive",
    "lethality": "low|medium|high|brutal"
  }
}`;

    const response = await model.invoke(prompt);
    const content = typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);

    // Extract JSON from response
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { errors: ["Failed to parse world seed JSON from model response"] };
    }

    const worldSeed = JSON.parse(jsonMatch[0]) as WorldSeed;
    return { worldSeed };
  } catch (error) {
    return { errors: [`World seed generation failed: ${error}`] };
  }
}

/**
 * Orchestrate parallel generation via Send()
 * This is used as a conditional edge function, not a node
 */
function fanOutToGenerators(state: WorldGenStateType): Send[] | string {
  if (!state.worldSeed || state.errors.length > 0) {
    return "assemble"; // Error state, go directly to assemble
  }

  const counts = TIER_COUNTS[state.tier];
  const generators = [
    { type: "archetypes", count: counts.archetypes },
    { type: "locations", count: counts.locations },
    { type: "npcs", count: counts.npcs },
    { type: "monsters", count: counts.monsters },
    { type: "items", count: counts.items },
    { type: "encounters", count: counts.encounters },
    { type: "situations", count: counts.situations },
  ];

  return generators.map(
    (gen) =>
      new Send("generate_content", {
        ...state,
        generatorType: gen.type,
        generatorCount: gen.count,
      })
  );
}

/**
 * Generic content generator node (handles all content types)
 */
async function generateContentNode(
  state: WorldGenStateType,
  config: { configurable?: { model?: BaseChatModel } }
): Promise<Partial<WorldGenStateType>> {
  const generatorType = state.generatorType;
  const generatorCount = state.generatorCount;
  const worldSeed = state.worldSeed;
  const model = config.configurable?.model;

  if (!generatorType || !generatorCount) {
    return {
      errors: ["Generator type or count not specified"],
      generatorsCompleted: [],
    };
  }

  if (!model || !worldSeed) {
    return {
      errors: [`${generatorType}: No model or world seed available`],
      generatorsCompleted: [generatorType],
    };
  }

  try {
    const prompt = buildGeneratorPrompt(generatorType, generatorCount, worldSeed);
    const response = await model.invoke(prompt);
    const content = typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);

    // Extract JSON array from response
    const jsonMatch = content.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      return {
        errors: [`${generatorType}: Failed to parse JSON array from response`],
        generatorsCompleted: [generatorType],
      };
    }

    const items = JSON.parse(jsonMatch[0]) as unknown[];

    // Return result with the appropriate key
    const result: Partial<WorldGenStateType> = {
      generatorsCompleted: [generatorType],
    };

    // Set the appropriate content array
    switch (generatorType) {
      case "archetypes":
        result.archetypes = items;
        break;
      case "locations":
        result.locations = items;
        break;
      case "npcs":
        result.npcs = items;
        break;
      case "monsters":
        result.monsters = items;
        break;
      case "items":
        result.items = items;
        break;
      case "encounters":
        result.encounters = items;
        break;
      case "situations":
        result.situations = items;
        break;
    }

    return result;
  } catch (error) {
    return {
      errors: [`${generatorType}: Generation failed - ${error}`],
      generatorsCompleted: [generatorType],
    };
  }
}

/**
 * Build prompt for a specific content type
 */
function buildGeneratorPrompt(
  type: string,
  count: number,
  worldSeed: WorldSeed
): string {
  const contextBlock = `
World: ${worldSeed.name}
Description: ${worldSeed.description}
Tone: ${worldSeed.tone}
Themes: ${worldSeed.themes.join(", ")}
Settings: ${JSON.stringify(worldSeed.settings)}
`;

  const prompts: Record<string, string> = {
    archetypes: `Generate ${count} playable character archetypes for this world:
${contextBlock}
Each archetype should have: id, name, description, abilities (STR/AGI/WIT/CON bonuses), startingSkills, startingGear, specialAbility.
Respond with a JSON array.`,

    locations: `Generate ${count} interesting locations for this world:
${contextBlock}
Each location should have: id, name, type, description, atmosphere, pointsOfInterest, encounters, secrets.
Respond with a JSON array.`,

    npcs: `Generate ${count} memorable NPCs for this world:
${contextBlock}
Each NPC should have: id, name, role, description, personality, motivation, secrets, connections.
Respond with a JSON array.`,

    monsters: `Generate ${count} monsters/enemies for this world:
${contextBlock}
Each monster should have: id, name, threatTier (minion/standard/elite/boss), hp, abilities, attacks, specialAbilities, description.
Respond with a JSON array.`,

    items: `Generate ${count} items for this world:
${contextBlock}
Include weapons, armor, consumables, and special items. Each should have: id, name, type, description, effects, rarity.
Respond with a JSON array.`,

    encounters: `Generate ${count} encounters for this world:
${contextBlock}
Include combat, social, and environmental encounters. Each should have: id, name, type, description, participants, resolution, rewards.
Respond with a JSON array.`,

    situations: `Generate ${count} dramatic situations (Alexandrian-style nodes) for this world:
${contextBlock}
Each situation should have: id, name, description, stakes, clock (stages), leads (clues pointing here), possibleOutcomes.
Respond with a JSON array.`,
  };

  return prompts[type] || `Generate ${count} ${type} items. Respond with a JSON array.`;
}

/**
 * Assemble all content into final world pack
 */
async function assembleWorldPackNode(
  state: WorldGenStateType,
  config: { configurable?: { packSaver?: (packId: string, pack: unknown) => Promise<void> } }
): Promise<Partial<WorldGenStateType>> {
  const worldPack = {
    id: state.packId,
    metadata: {
      name: state.worldSeed?.name ?? "Unknown World",
      version: "1.0.0",
      generatedAt: new Date().toISOString(),
      campaignSeed: state.campaignSeed,
      tier: state.tier,
    },
    worldSeed: state.worldSeed,
    archetypes: state.archetypes,
    locations: state.locations,
    npcs: state.npcs,
    monsters: state.monsters,
    items: state.items,
    encounters: state.encounters,
    situations: state.situations,
  };

  // Save if saver provided
  const packSaver = config.configurable?.packSaver;
  if (packSaver) {
    try {
      await packSaver(state.packId, worldPack);
    } catch (error) {
      return {
        worldPack,
        errors: [`Failed to save world pack: ${error}`],
      };
    }
  }

  return { worldPack };
}

// ============================================================================
// Conditional Routing
// ============================================================================

// ============================================================================
// Graph Definition
// ============================================================================

const worldGenGraphBuilder = new StateGraph(WorldGenState)
  .addNode("generate_seed", generateSeedNode)
  .addNode("generate_content", generateContentNode)
  .addNode("assemble", assembleWorldPackNode)

  .addEdge("__start__", "generate_seed")
  // After seed generation, fan out to parallel content generators via Send()
  // The fanOutToGenerators function returns Send[] for parallel execution
  // or "assemble" string if there's an error
  .addConditionalEdges("generate_seed", fanOutToGenerators, ["generate_content", "assemble"])
  // All generate_content nodes converge at assemble
  .addEdge("generate_content", "assemble")
  .addEdge("assemble", END);

/**
 * Compiled world generator graph
 */
export const worldGenGraph = worldGenGraphBuilder.compile();

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Transform state to output format
 */
export function stateToOutput(state: WorldGenStateFields): WorldGenOutput {
  return {
    success: state.errors.length === 0 && state.worldPack !== null,
    packId: state.packId,
    stats: {
      archetypes: state.archetypes.length,
      locations: state.locations.length,
      npcs: state.npcs.length,
      monsters: state.monsters.length,
      items: state.items.length,
      encounters: state.encounters.length,
      situations: state.situations.length,
    },
    errors: state.errors,
  };
}

/**
 * Execute world generation
 *
 * @param input - World generation input
 * @param model - LLM model for content generation
 * @param packSaver - Optional function to save the world pack
 * @returns World generation result
 */
export async function generateWorld(
  input: WorldGenInput,
  model: BaseChatModel,
  packSaver?: (packId: string, pack: unknown) => Promise<void>
): Promise<WorldGenOutput> {
  const packId = input.packId ?? `world-${Date.now()}`;

  const initialState: WorldGenStateFields = {
    sessionId: input.sessionId,
    campaignSeed: input.campaignSeed,
    tier: input.tier ?? "medium",
    packId,
    worldSeed: null,
    archetypes: [],
    locations: [],
    npcs: [],
    monsters: [],
    items: [],
    encounters: [],
    situations: [],
    generatorsCompleted: [],
    errors: [],
    worldPack: null,
  };

  const result = await worldGenGraph.invoke(initialState, {
    configurable: {
      model,
      packSaver,
    },
  });

  return stateToOutput(result as WorldGenStateFields);
}
