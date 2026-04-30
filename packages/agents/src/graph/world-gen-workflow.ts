/**
 * World Generation Workflow
 *
 * Deterministic LangGraph workflow for world generation.
 * Uses Send API for true parallel execution of content generators.
 *
 * Flow:
 *   START → generateSeed → dispatchWave1Workers → [7 parallel workers] → wave1Complete
 *         → dispatchWave2Workers → [3 parallel workers] → assembleWorldPack → END
 */

import { StateGraph, END, START, Send } from "@langchain/langgraph";
import { MemorySaver } from "@langchain/langgraph";
import { WorldGenStateAnnotation, type WorldGenState } from "./world-gen-state.js";
import {
  generateSeedNode,
  generateArchetypesNode,
  generateMonstersNode,
  generateItemsNode,
  generateEncountersNode,
  generateLocationsNode,
  generateNPCsNode,
  generateNarrativeNode,
  wave1CompleteNode,
  generateSituationsNode,
  generateArcsNode,
  generateFactionsNode,
  assembleWorldPackNode,
  setProgressPublisher,
  type ProgressPublisher,
} from "./world-gen-nodes.js";

// Re-export for API route
export { setProgressPublisher, type ProgressPublisher };

// ============================================================================
// Wave Dispatch Functions
// ============================================================================

/**
 * Dispatch Wave 1 workers in parallel
 * Each worker receives the worldSeed context and runs independently
 */
function dispatchWave1Workers(state: WorldGenState): Send[] {
  if (!state.worldSeed) {
    console.error("[dispatchWave1Workers] No worldSeed available!");
    return [];
  }

  // Common context for all wave 1 workers
  const context = {
    worldSeed: state.worldSeed,
    tier: state.input.tier,
    packId: state.input.packId,
  };

  console.log("[dispatchWave1Workers] Dispatching 7 parallel workers");

  // Fan out to all 7 content generators IN PARALLEL
  return [
    new Send("generateArchetypes", context),
    new Send("generateMonsters", context),
    new Send("generateItems", context),
    new Send("generateEncounters", context),
    new Send("generateLocations", context),
    new Send("generateNPCs", context),
    new Send("generateNarrative", context),
  ];
}

/**
 * Dispatch Wave 2 workers in parallel
 * These depend on Wave 1 content (locations, NPCs, situations for arcs)
 */
function dispatchWave2Workers(state: WorldGenState): Send[] {
  if (!state.worldSeed) {
    console.error("[dispatchWave2Workers] No worldSeed available!");
    return [];
  }

  // Context includes wave 1 content that wave 2 depends on
  const situationsContext = {
    worldSeed: state.worldSeed,
    tier: state.input.tier,
    packId: state.input.packId,
    locations: state.locations,
    npcs: state.npcs,
  };

  // Arcs need situations, but we'll generate them with references
  // The arc node will use seed-based IDs since situations are generated in parallel
  const arcsContext = {
    worldSeed: state.worldSeed,
    tier: state.input.tier,
    packId: state.input.packId,
    locations: state.locations,
    npcs: state.npcs,
    // situations will be empty at dispatch time since they're generated in parallel
    situations: [],
  };

  // Factions need NPCs + locations (no situation dependency)
  const factionsContext = {
    worldSeed: state.worldSeed,
    tier: state.input.tier,
    packId: state.input.packId,
    locations: state.locations,
    npcs: state.npcs,
  };

  console.log("[dispatchWave2Workers] Dispatching 3 parallel workers");

  return [
    new Send("generateSituations", situationsContext),
    new Send("generateArcs", arcsContext),
    new Send("generateFactions", factionsContext),
  ];
}

// ============================================================================
// Routing Functions
// ============================================================================

/**
 * Route after seed generation
 * If error, go to END; otherwise dispatch wave 1 workers
 */
function routeAfterSeed(state: WorldGenState): Send[] | typeof END {
  if (state.phase === "error" || !state.worldSeed) {
    console.log("[routeAfterSeed] Error or no seed, ending");
    return END;
  }

  return dispatchWave1Workers(state);
}

/**
 * Route after wave 1 complete
 * Dispatch wave 2 workers
 */
function routeAfterWave1(state: WorldGenState): Send[] | typeof END {
  if (state.phase === "error") {
    console.log("[routeAfterWave1] Error, ending");
    return END;
  }

  return dispatchWave2Workers(state);
}

/**
 * Route after assembly
 * Always ends
 */
function routeAfterAssembly(_state: WorldGenState): typeof END {
  return END;
}

// ============================================================================
// Graph Definition
// ============================================================================

/**
 * World generation workflow graph
 *
 * Architecture:
 * - generateSeed: Creates world foundation (sequential)
 * - Wave 1: 7 parallel workers for core content
 * - wave1Complete: Convergence point for wave 1
 * - Wave 2: 3 parallel workers for dependent content (situations, arcs, factions)
 * - assembleWorldPack: Final assembly (convergence)
 */
const worldGenGraph = new StateGraph(WorldGenStateAnnotation)
  // =========================================================================
  // Nodes
  // =========================================================================

  // Seed generation (sequential)
  .addNode("generateSeed", generateSeedNode)

  // Wave 1 workers (parallel via Send)
  .addNode("generateArchetypes", generateArchetypesNode)
  .addNode("generateMonsters", generateMonstersNode)
  .addNode("generateItems", generateItemsNode)
  .addNode("generateEncounters", generateEncountersNode)
  .addNode("generateLocations", generateLocationsNode)
  .addNode("generateNPCs", generateNPCsNode)
  .addNode("generateNarrative", generateNarrativeNode)

  // Wave 1 convergence
  .addNode("wave1Complete", wave1CompleteNode)

  // Wave 2 workers (parallel via Send)
  .addNode("generateSituations", generateSituationsNode)
  .addNode("generateArcs", generateArcsNode)
  .addNode("generateFactions", generateFactionsNode)

  // Final assembly
  .addNode("assembleWorldPack", assembleWorldPackNode)

  // =========================================================================
  // Edges
  // =========================================================================

  // START → seed generation
  .addEdge(START, "generateSeed")

  // Seed → conditional dispatch to wave 1 workers
  .addConditionalEdges("generateSeed", routeAfterSeed)

  // Wave 1 workers all converge to wave1Complete
  .addEdge("generateArchetypes", "wave1Complete")
  .addEdge("generateMonsters", "wave1Complete")
  .addEdge("generateItems", "wave1Complete")
  .addEdge("generateEncounters", "wave1Complete")
  .addEdge("generateLocations", "wave1Complete")
  .addEdge("generateNPCs", "wave1Complete")
  .addEdge("generateNarrative", "wave1Complete")

  // wave1Complete → conditional dispatch to wave 2 workers
  .addConditionalEdges("wave1Complete", routeAfterWave1)

  // Wave 2 workers converge to assembly
  .addEdge("generateSituations", "assembleWorldPack")
  .addEdge("generateArcs", "assembleWorldPack")
  .addEdge("generateFactions", "assembleWorldPack")

  // Assembly → END
  .addConditionalEdges("assembleWorldPack", routeAfterAssembly);

// ============================================================================
// Types
// ============================================================================

import type { RunnableConfig } from "@langchain/core/runnables";

/**
 * Simplified interface for the compiled workflow
 * This avoids TypeScript serialization limits while exposing the methods we need
 */
export interface WorldGenWorkflow {
  invoke(
    input: Partial<WorldGenState>,
    config?: RunnableConfig & { configurable?: { thread_id: string } }
  ): Promise<WorldGenState>;

  stream(
    input: Partial<WorldGenState>,
    config?: RunnableConfig & { configurable?: { thread_id: string } }
  ): AsyncGenerator<Partial<WorldGenState>, void, unknown>;
}

export type { WorldGenState } from "./world-gen-state.js";

// ============================================================================
// Compiled Workflow Export
// ============================================================================

/**
 * Create a new world generation workflow instance
 *
 * @example
 * ```typescript
 * const workflow = createWorldGenWorkflow();
 *
 * const result = await workflow.invoke({
 *   input: {
 *     campaignSeed: "A noir detective story in a steampunk city",
 *     tier: "medium",
 *     packId: "my-world-123",
 *   },
 * }, { configurable: { thread_id: "my-thread" } });
 *
 * console.log(result.worldPack);
 * ```
 */
export function createWorldGenWorkflow(): WorldGenWorkflow {
  const compiled = worldGenGraph.compile({
    checkpointer: new MemorySaver(),
  });
  return compiled as unknown as WorldGenWorkflow;
}
