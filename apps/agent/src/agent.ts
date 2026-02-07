/**
 * RPG Deep Agent Graph
 *
 * CopilotKit-compatible LangGraph agent integrating the RPG deep agent
 * with 80+ tools for tabletop RPG gameplay.
 *
 * Uses the graph builder from @rpg-mcp/agents library.
 */

import {
  createRPGDeepAgent,
  createRPGGraph,
  type RPGDeepAgent,
} from "@rpg-mcp/agents";
import { createInMemoryEventBus } from "@rpg-mcp/tools";

// Use HTTP-based storage to read from Payload CMS (MongoDB)
// This ensures agent sees the same data as the UI
import { sessionManager, worldPackManager } from "./http-storage.js";

// ============================================================================
// Agent Factory
// ============================================================================

/**
 * Create an RPGDeepAgent for the given session
 */
async function createAgentForSession(
  sessionId: string,
  worldPackId?: string
): Promise<RPGDeepAgent> {
  console.log("[createAgentForSession] Creating agent for", sessionId, worldPackId);
  const startTime = Date.now();

  const agent = await createRPGDeepAgent({
    sessionId,
    worldPackId,
    sessions: sessionManager,
    worldPacks: worldPackManager,
    eventBus: createInMemoryEventBus(),
    threadId: sessionId,
  });

  console.log("[createAgentForSession] Agent created in", Date.now() - startTime, "ms");
  return agent;
}

// ============================================================================
// Compile Graph
// ============================================================================

const { graph, agentCache } = createRPGGraph({
  sessionManager,
  worldPackManager,
  getAgent: createAgentForSession,
});

// Export for LangGraph server
export { graph };

// Export cache utilities for testing/debugging
export { agentCache };
