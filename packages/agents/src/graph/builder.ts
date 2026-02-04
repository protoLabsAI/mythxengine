/**
 * RPG State Graph Builder
 *
 * Constructs the CopilotKit-compatible LangGraph StateGraph
 * for the RPG deep agent system.
 */

import { z } from "zod";
import { RunnableConfig } from "@langchain/core/runnables";
import { AIMessage, type BaseMessageLike } from "@langchain/core/messages";
import { MemorySaver, START, StateGraph, END } from "@langchain/langgraph";
// Ambient module declaration in src/copilotkit-sdk.d.ts
import { copilotkitEmitState } from "@copilotkit/sdk-js/langgraph";
import type { ISessionManager, IWorldPackManager, SessionState, Character, Player, BusEvent } from "@rpg-mcp/types";

import {
  RPGAgentStateAnnotation,
  type RPGAgentState,
  type GameSnapshot,
  type CharacterSnapshot,
  type CombatSnapshot,
  type TimeSnapshot,
  type CopilotKitContextItem,
  type GameEventForSync,
} from "./state.js";
import type { RPGDeepAgent } from "../rpg-deep-agent.js";

// ============================================================================
// Graph Builder Configuration
// ============================================================================

/**
 * Zod schema for RPGGraphConfig validation
 * Note: We can't fully validate interface implementations with Zod,
 * but we can verify the required properties exist
 */
export const RPGGraphConfigSchema = z.object({
  sessionManager: z.object({
    get: z.function(),
    getOrCreate: z.function(),
    save: z.function(),
  }).passthrough(),
  worldPackManager: z.object({
    get: z.function(),
    list: z.function(),
  }).passthrough(),
  deepAgent: z.any().optional(),
  getAgent: z.function().optional(),
}).refine(
  (config) => config.deepAgent || config.getAgent,
  { message: "Either deepAgent or getAgent must be provided" }
);

export interface RPGGraphConfig {
  sessionManager: ISessionManager;
  worldPackManager: IWorldPackManager;
  /** Optional: Pre-created deep agent. If not provided, getAgent must be. */
  deepAgent?: RPGDeepAgent;
  /** Factory function to get/create agent for a session */
  getAgent?: (sessionId: string, worldPackId?: string) => Promise<RPGDeepAgent>;
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Extract a value from CopilotKit context by description keyword
 */
function extractFromContext(
  context: CopilotKitContextItem[] | undefined,
  keyword: string
): string | null {
  if (!context) return null;
  const item = context.find((c) =>
    c.description.toLowerCase().includes(keyword.toLowerCase())
  );
  return item?.value ?? null;
}

/**
 * Context message format: [SYSTEM:CONTEXT] sessionId=xxx worldPackId=yyy
 */
const CONTEXT_MESSAGE_PREFIX = "[SYSTEM:CONTEXT]";

/**
 * Parse session and world IDs from context message in conversation
 */
function parseContextFromMessages(
  messages: unknown[]
): { sessionId: string | null; worldPackId: string | null } {
  for (const msg of messages) {
    const typedMsg = msg as { content?: unknown };
    const content = typedMsg.content;

    if (typeof content === "string" && content.startsWith(CONTEXT_MESSAGE_PREFIX)) {
      console.log("[parseContextFromMessages] Found context message:", content);

      // Parse: [SYSTEM:CONTEXT] sessionId=xxx worldPackId=yyy
      const sessionMatch = content.match(/sessionId=([^\s]+)/);
      const worldMatch = content.match(/worldPackId=([^\s]+)/);

      return {
        sessionId: sessionMatch?.[1] ?? null,
        worldPackId: worldMatch?.[1] ?? null,
      };
    }
  }

  return { sessionId: null, worldPackId: null };
}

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
          initiative: session.combat!.turnOrder.length - index,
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

/**
 * Build dynamic game context string for agent injection
 * Provides current state summary so agent knows party status, time, etc.
 */
function buildGameContext(session: SessionState): string {
  const lines: string[] = [];
  lines.push("## Current Game State");

  // Time (12-hour format with AM/PM)
  const { day, hour, minute } = session.gameTime;
  const period = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  lines.push(`**Time:** Day ${day}, ${hour12}:${String(minute).padStart(2, "0")} ${period}`);

  // Party status
  const characters = Object.values(session.characters);
  if (characters.length > 0) {
    lines.push("");
    lines.push("### Party Status");
    for (const char of characters) {
      const conditions = char.conditions.length > 0
        ? ` | ${char.conditions.map((c: { name: string }) => c.name).join(", ")}`
        : "";
      lines.push(`- **${char.name}**: ${char.hp.current}/${char.hp.max} HP${conditions}`);
    }
  }

  // Combat state
  if (session.combat?.active) {
    lines.push("");
    lines.push(`### Combat Active (Round ${session.combat.round})`);
    const currentId = session.combat.currentTurnId;
    const allCombatants = { ...session.characters, ...session.enemies };
    const current = currentId ? allCombatants[currentId] : null;
    if (current) {
      lines.push(`Current turn: **${current.name}**`);
    }
  }

  // Deadlines
  if (session.deadlines && session.deadlines.length > 0) {
    lines.push("");
    lines.push("### Active Deadlines");
    for (const deadline of session.deadlines) {
      const exp = deadline.expiresAt;
      const expTime = `Day ${exp.day}, ${String(exp.hour).padStart(2, "0")}:${String(exp.minute ?? 0).padStart(2, "0")}`;
      lines.push(`- **${deadline.name}**: expires ${expTime}`);
    }
  }

  // Tone (from session notes)
  const toneNote = session.notes?.find((n: { tags?: string[] }) => n.tags?.includes("tone"));
  if (toneNote) {
    lines.push("");
    lines.push(`**Session Tone:** ${(toneNote as { content: string }).content.replace("Session tone: ", "")}`);
  }

  return lines.join("\n");
}

// ============================================================================
// Event Conversion
// ============================================================================

/**
 * Convert BusEvent from tool execution to GameEventForSync for CopilotKit state
 * This bridges the cross-process gap: tools emit BusEvents, CopilotKit syncs GameEventForSync
 */
function busEventToGameEvent(event: BusEvent): GameEventForSync {
  return {
    type: event.type,
    timestamp: new Date(event.timestamp).toISOString(),
    payload: event.payload as Record<string, unknown>,
  };
}

// ============================================================================
// Graph Node Factories
// ============================================================================

/**
 * Create the initialize node
 */
function createInitializeNode(graphConfig: RPGGraphConfig) {
  const { sessionManager } = graphConfig;

  return async function initializeNode(
    state: RPGAgentState,
    config: RunnableConfig
  ): Promise<Partial<RPGAgentState>> {
    console.log("[initializeNode] ========== DEBUG ==========");
    console.log("[initializeNode] state.initialized:", state.initialized);
    console.log("[initializeNode] state.sessionId:", state.sessionId);
    console.log("[initializeNode] state.messages count:", state.messages?.length ?? 0);

    // Skip if already initialized
    if (state.initialized && state.sessionId) {
      console.log("[initializeNode] Already initialized, skipping");
      return {};
    }

    // Emit: starting initialization
    await copilotkitEmitState(config, {
      ...state,
      currentActivity: "Loading session...",
    });

    // Priority 1: Parse context from messages (most reliable - injected by frontend)
    const messagesContext = parseContextFromMessages(state.messages ?? []);
    console.log("[initializeNode] Context from messages:", messagesContext);

    // Priority 2: CopilotKit context (fallback)
    const copilotkitContext = state.copilotkit?.context as CopilotKitContextItem[] | undefined;
    console.log("[initializeNode] CopilotKit context items:", copilotkitContext?.length ?? 0);

    // Get session ID from (in priority order):
    // 1. State (from previous runs)
    // 2. Context message in conversation (injected by frontend)
    // 3. CopilotKit readable context
    // 4. LangGraph config.configurable.thread_id
    // 5. Generate new UUID as last resort (should never happen)
    let sessionId = state.sessionId;
    if (!sessionId) {
      sessionId = messagesContext.sessionId;
      if (sessionId) console.log("[initializeNode] Session ID from context message:", sessionId);
    }
    if (!sessionId) {
      sessionId = extractFromContext(copilotkitContext, "session id");
      if (sessionId) console.log("[initializeNode] Session ID from CopilotKit context:", sessionId);
    }
    if (!sessionId) {
      sessionId = config.configurable?.thread_id as string;
      if (sessionId) console.log("[initializeNode] Session ID from config.thread_id:", sessionId);
    }
    if (!sessionId) {
      // In production, this indicates a configuration issue - the frontend should always provide session ID
      const errorMsg = "[initializeNode] CRITICAL: No session ID found from any source. " +
        "This indicates a configuration issue - session ID should be provided via context message, " +
        "CopilotKit context, or LangGraph thread_id.";

      if (process.env.NODE_ENV === "production") {
        console.error(errorMsg);
        throw new Error("Session ID not provided. Please ensure the frontend injects session context.");
      }

      // In development, generate a UUID but log prominently
      console.warn("⚠️ " + errorMsg);
      console.warn("⚠️ [initializeNode] Generating fallback session ID for development");
      sessionId = crypto.randomUUID();
      console.log("[initializeNode] Generated fallback session ID:", sessionId);
    }

    // Get worldPackId (same priority order)
    let worldPackId = state.worldPackId;
    if (!worldPackId) {
      worldPackId = messagesContext.worldPackId;
      if (worldPackId) console.log("[initializeNode] World pack ID from context message:", worldPackId);
    }
    if (!worldPackId) {
      worldPackId = extractFromContext(copilotkitContext, "world pack id");
      if (worldPackId) console.log("[initializeNode] World pack ID from CopilotKit context:", worldPackId);
    }

    // Check if session already exists
    let session = await sessionManager.get(sessionId);

    if (session) {
      console.log("[initializeNode] Found existing session:", sessionId);
      if (!worldPackId && session.worldPackId) {
        worldPackId = session.worldPackId;
      }
    } else {
      console.log("[initializeNode] Creating new session:", sessionId);
      await copilotkitEmitState(config, {
        ...state,
        currentActivity: "Creating new session...",
      });
      const sessionName = worldPackId
        ? `${worldPackId} Session`
        : `Game Session ${sessionId.slice(0, 8)}`;
      session = await sessionManager.getOrCreate(sessionId, sessionName);

      if (worldPackId && session.worldPackId !== worldPackId) {
        session.worldPackId = worldPackId;
        await sessionManager.save(session);
      }
    }

    // Build initial game snapshot
    const gameSnapshot = buildGameSnapshot(session, worldPackId);

    console.log("[initializeNode] Initialized session:", session.metadata.id, "worldPackId:", worldPackId);

    // Emit initial state to CopilotKit frontend
    await copilotkitEmitState(config, {
      sessionId: session.metadata.id,
      worldPackId,
      gameSnapshot,
      initialized: true,
      currentActivity: "Session loaded",
    });

    return {
      sessionId: session.metadata.id,
      worldPackId,
      gameSnapshot,
      initialized: true,
    };
  };
}

/**
 * Create the main RPG agent node
 */
function createRPGAgentNode(graphConfig: RPGGraphConfig) {
  const { sessionManager, deepAgent, getAgent } = graphConfig;

  return async function rpgAgentNode(
    state: RPGAgentState,
    config: RunnableConfig
  ): Promise<Partial<RPGAgentState>> {
    console.log("[rpgAgentNode] ========== DEBUG ==========");
    console.log("[rpgAgentNode] state.sessionId:", state.sessionId);
    console.log("[rpgAgentNode] state.worldPackId:", state.worldPackId);
    console.log("[rpgAgentNode] state.initialized:", state.initialized);
    console.log("[rpgAgentNode] config.configurable.thread_id:", config.configurable?.thread_id);

    if (!state.sessionId) {
      throw new Error("Session not initialized");
    }

    // Get the deep agent
    let agent: RPGDeepAgent;
    if (deepAgent) {
      agent = deepAgent;
    } else if (getAgent) {
      await copilotkitEmitState(config, {
        ...state,
        currentActivity: "Preparing the Game Master...",
      });
      agent = await getAgent(state.sessionId, state.worldPackId ?? undefined);
    } else {
      throw new Error("No deep agent or getAgent function provided");
    }

    // Convert messages to the format expected by the agent
    const messages = (state.messages as unknown as BaseMessageLike[]).map((msg) => {
      if (typeof msg === "string") {
        return { role: "user", content: msg };
      }
      const typedMsg = msg as { _getType?: () => string; content: unknown };
      const msgType = typedMsg._getType?.();

      // Map LangChain message types to standard roles
      let role: string;
      switch (msgType) {
        case "human":
          role = "user";
          break;
        case "system":
          role = "system";
          break;
        case "tool":
          role = "tool";
          break;
        case "ai":
        default:
          role = "assistant";
          break;
      }

      const content =
        typeof typedMsg.content === "string"
          ? typedMsg.content
          : JSON.stringify(typedMsg.content);
      return { role, content };
    });

    if (messages.length === 0) {
      console.log("[rpgAgentNode] No messages to process");
      return {};
    }

    console.log("[rpgAgentNode] Processing", messages.length, "messages");

    try {
      // Emit activity: processing
      await copilotkitEmitState(config, {
        sessionId: state.sessionId,
        worldPackId: state.worldPackId,
        gameSnapshot: state.gameSnapshot,
        initialized: true,
        currentActivity: "The GM is thinking...",
      });

      // Load session for dynamic context injection
      const session = await sessionManager.get(state.sessionId);

      // Build context-aware messages
      // Inject game context as a user message prefix (not system - that breaks Anthropic API)
      let contextMessages = messages;
      if (session && messages.length > 0) {
        const gameContext = buildGameContext(session);
        const lastMessage = messages[messages.length - 1];

        // Only inject if the last message is from the user
        if (lastMessage.role === "user") {
          // Prepend context to the user's message
          const enhancedMessages = [...messages.slice(0, -1)];
          enhancedMessages.push({
            role: "user",
            content: `[GAME STATE]\n${gameContext}\n\n[PLAYER MESSAGE]\n${lastMessage.content}`,
          });
          contextMessages = enhancedMessages;
          console.log("[rpgAgentNode] Injected game context into user message");
        }
      }

      console.log("[rpgAgentNode] Invoking deep agent");
      const startTime = Date.now();
      const result = await agent.invoke({ messages: contextMessages });
      console.log("[rpgAgentNode] Deep agent returned in", Date.now() - startTime, "ms");

      // Drain events collected during tool execution
      // These will be synced to frontend via CopilotKit state
      const collectedEvents = agent.drainEvents();
      console.log("[rpgAgentNode] Collected", collectedEvents.length, "events during execution");

      // Extract the response content
      const resultObj = result as {
        messages?: Array<{ content: string }>;
        output?: string;
      };
      const responseContent =
        resultObj.messages?.slice(-1)[0]?.content ??
        resultObj.output ??
        "I processed your request.";

      // Emit: updating game state
      await copilotkitEmitState(config, {
        sessionId: state.sessionId,
        worldPackId: state.worldPackId,
        gameSnapshot: state.gameSnapshot,
        initialized: true,
        currentActivity: "Updating game state...",
      });

      // Update game snapshot from session (reload to get any changes from agent)
      const updatedSession = await sessionManager.get(state.sessionId);
      const gameSnapshot = updatedSession
        ? buildGameSnapshot(updatedSession, state.worldPackId)
        : state.gameSnapshot;

      // Emit state to CopilotKit frontend (clear activity)
      console.log("[rpgAgentNode] Emitting state with gameSnapshot");
      await copilotkitEmitState(config, {
        sessionId: state.sessionId,
        worldPackId: state.worldPackId,
        gameSnapshot,
        initialized: true,
        currentActivity: null,
      });

      // Create response message
      const responseMessage = new AIMessage({ content: responseContent });

      // Convert collected events to GameEventForSync format
      const pendingEvents = collectedEvents.map(busEventToGameEvent);

      return {
        messages: [responseMessage],
        gameSnapshot,
        pendingEvents,
      };
    } catch (error) {
      console.error("RPG Agent error:", error);

      // Clear activity on error
      await copilotkitEmitState(config, {
        sessionId: state.sessionId,
        worldPackId: state.worldPackId,
        gameSnapshot: state.gameSnapshot,
        initialized: true,
        currentActivity: null,
      });

      const errorMessage = new AIMessage({
        content: `I encountered an error: ${error instanceof Error ? error.message : "Unknown error"}. Please try again.`,
      });

      return {
        messages: [errorMessage],
      };
    }
  };
}

/**
 * Create wait for input node (human-in-the-loop)
 */
function createWaitForInputNode() {
  return async function waitForInputNode(
    _state: RPGAgentState,
    _config: RunnableConfig
  ): Promise<Partial<RPGAgentState>> {
    return { pendingInterrupt: null };
  };
}

// ============================================================================
// Routing Functions
// ============================================================================

function shouldContinue(state: RPGAgentState): string {
  if (state.pendingInterrupt) {
    return "wait_for_input";
  }
  return END;
}

function routeFromStart(state: RPGAgentState): string {
  if (!state.initialized || !state.sessionId) {
    return "initialize";
  }
  return "rpg_agent";
}

// ============================================================================
// Graph Builder
// ============================================================================

/**
 * Build the RPG StateGraph
 *
 * @param graphConfig - Configuration including session manager and deep agent
 * @returns Compiled LangGraph StateGraph
 * @throws Error if config validation fails
 */
export function buildRPGStateGraph(graphConfig: RPGGraphConfig) {
  // Validate config at boundary
  const validationResult = RPGGraphConfigSchema.safeParse(graphConfig);
  if (!validationResult.success) {
    throw new Error(
      `Invalid RPGGraphConfig: ${validationResult.error.errors.map(e => e.message).join(", ")}`
    );
  }

  const workflow = new StateGraph(RPGAgentStateAnnotation)
    // Add nodes
    .addNode("initialize", createInitializeNode(graphConfig))
    .addNode("rpg_agent", createRPGAgentNode(graphConfig))
    .addNode("wait_for_input", createWaitForInputNode())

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

  // Compile with memory checkpointer
  const memory = new MemorySaver();
  return workflow.compile({ checkpointer: memory });
}

/**
 * Create a pre-configured RPG graph with agent caching
 *
 * @param graphConfig - Configuration
 * @returns Object with compiled graph and agent cache
 * @throws Error if config validation fails
 */
export function createRPGGraph(graphConfig: RPGGraphConfig) {
  // Validate config at boundary
  const validationResult = RPGGraphConfigSchema.safeParse(graphConfig);
  if (!validationResult.success) {
    throw new Error(
      `Invalid RPGGraphConfig: ${validationResult.error.errors.map(e => e.message).join(", ")}`
    );
  }

  const agentCache = new Map<string, RPGDeepAgent>();

  // Wrap getAgent with caching
  const getAgentCached = async (sessionId: string, worldPackId?: string): Promise<RPGDeepAgent> => {
    const cacheKey = `${sessionId}:${worldPackId ?? "none"}`;

    const cached = agentCache.get(cacheKey);
    if (cached) {
      console.log("[createRPGGraph] Using cached agent for", cacheKey);
      return cached;
    }

    if (!graphConfig.getAgent) {
      throw new Error("No getAgent function provided and no cached agent");
    }

    console.log("[createRPGGraph] Creating new agent for", cacheKey);
    const agent = await graphConfig.getAgent(sessionId, worldPackId);
    agentCache.set(cacheKey, agent);
    return agent;
  };

  const graph = buildRPGStateGraph({
    ...graphConfig,
    getAgent: getAgentCached,
  });

  return {
    graph,
    agentCache,
    clearCache: () => agentCache.clear(),
  };
}
