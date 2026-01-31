/**
 * RPG Deep Agent Graph
 *
 * CopilotKit-compatible LangGraph agent integrating the RPG deep agent
 * with 80+ tools for tabletop RPG gameplay.
 */

import { RunnableConfig } from "@langchain/core/runnables";
import { AIMessage, type BaseMessageLike } from "@langchain/core/messages";
import { MemorySaver, START, StateGraph, END } from "@langchain/langgraph";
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
 * Extract worldPackId from CopilotKit context
 */
function extractWorldPackIdFromContext(
  context: Array<{ description: string; value: string }> | undefined
): string | null {
  if (!context) return null;
  const worldContext = context.find((c) =>
    c.description.toLowerCase().includes("world pack id")
  );
  return worldContext?.value ?? null;
}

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

  // Get thread ID from config (must be a valid UUID from CopilotKit)
  // or generate a new UUID as fallback
  const threadId =
    (config.configurable?.thread_id as string) ??
    crypto.randomUUID();

  // Get worldPackId from:
  // 1. State (from useCoAgent initialState)
  // 2. CopilotKit context (from useCopilotReadable)
  // 3. Existing session metadata
  let worldPackId = state.worldPackId;
  if (!worldPackId) {
    worldPackId = extractWorldPackIdFromContext(state.copilotkit?.context as Array<{ description: string; value: string }> | undefined);
  }

  // Check if session already exists
  let session = await sessionManager.get(threadId);

  if (session) {
    // Session exists - use its worldPackId if not set
    if (!worldPackId && session.worldPackId) {
      worldPackId = session.worldPackId;
    }
  } else {
    // Create new session with worldPackId
    const sessionName = worldPackId
      ? `${worldPackId} Session`
      : `Game Session ${threadId.slice(0, 8)}`;
    session = await sessionManager.getOrCreate(threadId, sessionName);

    // Update session with worldPackId if we have one
    if (worldPackId && session.worldPackId !== worldPackId) {
      session.worldPackId = worldPackId;
      await sessionManager.save(session);
    }
  }

  // Build initial game snapshot
  const gameSnapshot = buildGameSnapshot(session, worldPackId);

  return {
    sessionId: session.metadata.id,
    worldPackId,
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

  // Note: CopilotKit frontend actions are available via state.copilotkit?.actions
  // The deep agent handles tools internally via copilotkitMiddleware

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

  // Pass the FULL message history to the deep agent for context
  // This ensures the agent has conversation continuity between requests
  if (messages.length === 0) {
    // No messages to process, return current state
    return {};
  }

  try {
    // Invoke the deep agent with FULL conversation history
    // This ensures the agent has context from previous messages
    const result = await agent.invoke({
      messages,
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
 *
 * The deep agent handles tools internally, so we always go to END
 * unless there's a pending interrupt for human-in-the-loop
 */
function shouldContinue(state: RPGAgentState): string {
  // Check if there's a pending interrupt
  if (state.pendingInterrupt) {
    return "wait_for_input";
  }

  // Deep agent handles tools internally - always end after processing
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
  .addNode("wait_for_input", waitForInputNode)

  // Add edges
  .addConditionalEdges(START, routeFromStart, {
    initialize: "initialize",
    rpg_agent: "rpg_agent",
  })
  .addEdge("initialize", "rpg_agent")
  .addEdge("wait_for_input", "rpg_agent")
  .addConditionalEdges("rpg_agent", shouldContinue, {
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
