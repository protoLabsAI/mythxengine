/**
 * World Generation Agent Graph
 *
 * LangGraph-compatible agent for world generation.
 * Uses the graph builder from @rpg-mcp/agents library.
 */

import { createWorldGenGraph } from "@rpg-mcp/agents";
import { sessionManager, worldPackManager } from "./storage.js";

// ============================================================================
// Compile Graph
// ============================================================================

const { graph } = createWorldGenGraph({
  sessionManager,
  worldPackManager,
});

// Export for LangGraph server
export { graph };
