/**
 * RPG Deep Agent Graph
 *
 * CopilotKit-compatible LangGraph agent integrating the RPG deep agent
 * with 80+ tools for tabletop RPG gameplay.
 */

import { RunnableConfig } from "@langchain/core/runnables";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { AIMessage, type BaseMessageLike } from "@langchain/core/messages";
import { MemorySaver, START, StateGraph, END } from "@langchain/langgraph";
import { convertActionsToDynamicStructuredTools } from "./copilotkit.js";
import {
  createRPGDeepAgent,
  type RPGDeepAgent,
} from "@rpg-mcp/agents";
import { createInMemoryEventBus } from "@rpg-mcp/tools";
import type { SessionState, Character, Player } from "@rpg-mcp/types";

import {
  RPGAgentStateAnnotation,
  type RPGAgentState,
  type GameSnapshot,
  type CharacterSnapshot,
  type CombatSnapshot,
  type TimeSnapshot,
} from "./state.js";
import { sessionManager, worldPackManager } from "./storage.js";

// ============================================================================
// Agent Cache
// ============================================================================

/**
 * Cache of RPGDeepAgent instances keyed by sessionId
 * Avoids recreating the agent on every request
 */
const agentCache = new Map<string, RPGDeepAgent>();

/**
 * Get or create an RPGDeepAgent for the given session
 */
async function getOrCreateAgent(
  sessionId: string,
  worldPackId?: string
): Promise<RPGDeepAgent> {
  const cacheKey = `${sessionId}:${worldPackId ?? "none"}`;

  const cached = agentCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const agent = await createRPGDeepAgent({
    sessionId,
    worldPackId,
    sessions: sessionManager,
    worldPacks: worldPackManager,
    eventBus: createInMemoryEventBus(),
    threadId: sessionId,
  });

  agentCache.set(cacheKey, agent);
  return agent;
}

// ============================================================================
// Game Snapshot Builder
// ============================================================================

/**
 * Build a GameSnapshot from session state
 */
function buildGameSnapshot(
  session: SessionState,
  worldPackId: string | null
): GameSnapshot {
  // Get players record (may be undefined in older sessions)
  const playersRecord = session.players ?? {};
  const playersList = Object.values(playersRecord);

  // Build character snapshots
  const characters: CharacterSnapshot[] = Object.values(session.characters).map(
    (char: Character) => ({
      id: char.id,
      name: char.name,
      hp: char.hp.current,
      maxHp: char.hp.max,
      conditions: char.conditions.map((c) => c.name),
      isPlayer: playersList.some((p: Player) => p.characterId === char.id),
    })
  );

  // Build combat snapshot if active
  let combat: CombatSnapshot | null = null;
  if (session.combat && session.combat.active) {
    // Combine characters and enemies for combatant lookup
    const allCombatants: Record<string, { id: string; name: string; hp: { current: number; max: number } }> = {
      ...session.characters,
      ...session.enemies,
    };

    combat = {
      active: session.combat.active,
      round: session.combat.round,
      currentTurnId: session.combat.currentTurnId,
      combatants: session.combat.turnOrder.map((id, index) => {
        const combatant = allCombatants[id];
        const isEnemy = id in session.enemies;
        return {
          id,
          name: combatant?.name ?? id,
          hp: combatant?.hp.current ?? 0,
          maxHp: combatant?.hp.max ?? 0,
          initiative: session.combat!.turnOrder.length - index, // Use order position as initiative
          isEnemy,
        };
      }),
    };
  }

  // Build time snapshot
  const time: TimeSnapshot = {
    day: session.gameTime.day,
    hour: session.gameTime.hour,
    minute: session.gameTime.minute,
    formatted: `Day ${session.gameTime.day}, ${String(session.gameTime.hour).padStart(2, "0")}:${String(session.gameTime.minute).padStart(2, "0")}`,
  };

  return {
    sessionId: session.metadata.id,
    worldPackId,
    characters,
    combat,
    time,
    lastUpdated: new Date().toISOString(),
  };
}

// ============================================================================
// Graph Nodes
// ============================================================================

/**
 * Initialize node - ensures session exists and sets up initial state
 */
async function initializeNode(
  state: RPGAgentState,
  config: RunnableConfig
): Promise<Partial<RPGAgentState>> {
  // Skip if already initialized
  if (state.initialized && state.sessionId) {
    return {};
  }

  // Generate session ID from config or create new one
  const threadId =
    (config.configurable?.thread_id as string) ??
    `session-${Date.now()}`;

  // Get or create session
  const session = await sessionManager.getOrCreate(threadId, `Game Session ${threadId}`);

  // Build initial game snapshot
  const gameSnapshot = buildGameSnapshot(session, state.worldPackId);

  return {
    sessionId: session.metadata.id,
    gameSnapshot,
    initialized: true,
  };
}

/**
 * Main RPG agent node - processes messages through the deep agent
 */
async function rpgAgentNode(
  state: RPGAgentState,
  config: RunnableConfig
): Promise<Partial<RPGAgentState>> {
  if (!state.sessionId) {
    throw new Error("Session not initialized");
  }

  // Get the RPG deep agent
  const agent = await getOrCreateAgent(
    state.sessionId,
    state.worldPackId ?? undefined
  );

  // Get frontend actions from CopilotKit
  const frontendTools = convertActionsToDynamicStructuredTools(
    state.copilotkit?.actions ?? []
  );

  // Convert messages to the format expected by the agent
  // The deep agent expects { role: string, content: string }[]
  const messages = (state.messages as unknown as BaseMessageLike[]).map((msg) => {
    if (typeof msg === "string") {
      return { role: "user", content: msg };
    }
    const typedMsg = msg as { _getType?: () => string; content: unknown };
    const role = typedMsg._getType?.() === "human" ? "user" : "assistant";
    const content =
      typeof typedMsg.content === "string"
        ? typedMsg.content
        : JSON.stringify(typedMsg.content);
    return { role, content };
  });

  // Filter to only include the last user message and any system context
  // The deep agent maintains its own conversation history
  const lastUserMessage = messages.filter((m) => m.role === "user").pop();
  if (!lastUserMessage) {
    // No user message to process, return current state
    return {};
  }

  try {
    // Invoke the deep agent
    const result = await agent.invoke({
      messages: [lastUserMessage],
    });

    // Extract the response content
    // The result structure depends on the deepagents SDK output
    const resultObj = result as {
      messages?: Array<{ content: string }>;
      output?: string;
    };
    const responseContent =
      resultObj.messages?.slice(-1)[0]?.content ??
      resultObj.output ??
      "I processed your request.";

    // Update game snapshot from session
    const session = await sessionManager.get(state.sessionId);
    const gameSnapshot = session
      ? buildGameSnapshot(session, state.worldPackId)
      : state.gameSnapshot;

    // Create response message
    const responseMessage = new AIMessage({
      content: responseContent,
    });

    return {
      messages: [responseMessage],
      gameSnapshot,
    };
  } catch (error) {
    console.error("RPG Agent error:", error);

    // Return error message
    const errorMessage = new AIMessage({
      content: `I encountered an error: ${error instanceof Error ? error.message : "Unknown error"}. Please try again.`,
    });

    return {
      messages: [errorMessage],
    };
  }
}

/**
 * Determine the next node based on state
 */
function shouldContinue(state: RPGAgentState): string {
  // Check if there's a pending interrupt
  if (state.pendingInterrupt) {
    return "wait_for_input";
  }

  // Check if the last message has tool calls
  const lastMessage = state.messages[state.messages.length - 1] as unknown as AIMessage;
  if (lastMessage?.tool_calls?.length) {
    // Check if it's a frontend action
    const actions = state.copilotkit?.actions;
    const toolCallName = lastMessage.tool_calls[0].name;

    if (!actions || actions.every((action: { name: string }) => action.name !== toolCallName)) {
      return "tool_node";
    }
  }

  return END;
}

/**
 * Route from START based on initialization
 */
function routeFromStart(state: RPGAgentState): string {
  if (!state.initialized || !state.sessionId) {
    return "initialize";
  }
  return "rpg_agent";
}

// ============================================================================
// Tool Node
// ============================================================================

/**
 * Empty tool node - the deep agent handles tools internally
 * This is here for CopilotKit frontend action support
 */
const toolNode = new ToolNode([]);

// ============================================================================
// Wait For Input Node (Human-in-the-Loop)
// ============================================================================

/**
 * Wait for human input node
 * Used for character creation confirmation, death choices, etc.
 */
async function waitForInputNode(
  state: RPGAgentState,
  _config: RunnableConfig
): Promise<Partial<RPGAgentState>> {
  // This node is a checkpoint - execution will pause here
  // and resume when the user provides input
  // The interrupt is handled by LangGraph's interrupt mechanism

  // Clear the interrupt once we reach this node
  // The user's response will come through as the next message
  return {
    pendingInterrupt: null,
  };
}

// ============================================================================
// Graph Definition
// ============================================================================

const workflow = new StateGraph(RPGAgentStateAnnotation)
  // Add nodes
  .addNode("initialize", initializeNode)
  .addNode("rpg_agent", rpgAgentNode)
  .addNode("tool_node", toolNode)
  .addNode("wait_for_input", waitForInputNode)

  // Add edges
  .addConditionalEdges(START, routeFromStart, {
    initialize: "initialize",
    rpg_agent: "rpg_agent",
  })
  .addEdge("initialize", "rpg_agent")
  .addEdge("tool_node", "rpg_agent")
  .addEdge("wait_for_input", "rpg_agent")
  .addConditionalEdges("rpg_agent", shouldContinue, {
    tool_node: "tool_node",
    wait_for_input: "wait_for_input",
    [END]: END,
  });

// ============================================================================
// Compile Graph
// ============================================================================

const memory = new MemorySaver();

export const graph = workflow.compile({
  checkpointer: memory,
});
