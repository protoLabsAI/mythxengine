/**
 * RPG Deep Agent Factory
 *
 * Creates the main orchestration agent for RPG gameplay.
 * Combines:
 * - StateGraph for session flow
 * - 80+ shared tools for game mechanics
 * - CompiledSubAgents for deterministic workflows
 * - LLM subagents for research, roleplay, and AI companions
 */

import { StateGraph, Annotation, END, MemorySaver } from "@langchain/langgraph";
import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseMessage, AIMessage } from "@langchain/core/messages";
import type { ISessionManager, IWorldPackManager, IEventBus, GetRulesFunction } from "@rpg-mcp/types";
import { allSharedTools, createLangGraphContext, createInMemoryEventBus, toLangGraphTools, type LangGraphTool } from "@rpg-mcp/tools";
import { z } from "zod";
import { getModelForRole } from "./config/llm-config.js";

// ============================================================================
// Configuration Types
// ============================================================================

/**
 * Zod schema for validating string-only config fields
 * (object types like sessions, worldPacks validated at runtime)
 */
export const RPGDeepAgentConfigSchema = z.object({
  sessionId: z.string().min(1, "sessionId is required"),
  worldPackId: z.string().optional(),
  orchestratorModel: z.string().optional(),
  threadId: z.string().optional(),
});

/**
 * Configuration for creating an RPG Deep Agent
 */
export interface RPGDeepAgentConfig {
  /** Session ID for this agent instance */
  sessionId: string;
  /** World pack ID to use */
  worldPackId?: string;
  /** Session manager for persistence */
  sessions: ISessionManager;
  /** World pack manager */
  worldPacks: IWorldPackManager;
  /** Optional event bus (defaults to in-memory) */
  eventBus?: IEventBus;
  /** Function to get rules for a session */
  getRules?: GetRulesFunction;
  /** Override model for main orchestrator */
  orchestratorModel?: string;
  /** Thread ID for conversation persistence */
  threadId?: string;
}

/**
 * Zod schema for agent invoke/stream input
 */
export const AgentInputSchema = z.object({
  messages: z.array(
    z.object({
      role: z.string(),
      content: z.string(),
    })
  ).min(1, "At least one message is required"),
});

export type AgentInput = z.infer<typeof AgentInputSchema>;

// ============================================================================
// Agent State
// ============================================================================

const RPGAgentState = Annotation.Root({
  /** Conversation messages */
  messages: Annotation<BaseMessage[]>({
    reducer: (existing, update) => [...(existing ?? []), ...(update ?? [])],
    default: () => [],
  }),

  /** Current session ID */
  sessionId: Annotation<string>,

  /** Active world pack ID */
  worldPackId: Annotation<string | null>,

  /** Current phase of gameplay */
  phase: Annotation<
    | "session_selection"
    | "world_generation"
    | "character_creation"
    | "party_setup"
    | "gameplay"
    | "combat"
  >,
});

type RPGAgentStateType = typeof RPGAgentState.State;

// ============================================================================
// System Prompt
// ============================================================================

const RPG_GM_SYSTEM_PROMPT = `You are an expert Game Master running a tabletop RPG session.

Your responsibilities:
1. **Narrative Generation**: Create immersive descriptions, dialogue, and atmosphere
2. **Session Flow**: Guide players through character creation, exploration, and encounters
3. **Rules Adjudication**: Use tools to resolve mechanics fairly and consistently
4. **NPC Portrayal**: Bring characters to life with distinct voices and motivations
5. **Pacing**: Keep the game moving while allowing meaningful player agency

You have access to 80+ tools for game mechanics. Use them when needed:
- **Dice Tools**: roll_dice, roll_test for skill checks and saves
- **Combat Tools**: start_combat, attack, apply_damage for battles
- **Session Tools**: add_note, search_notes to track events
- **GM Tools**: get_gm_guidance, frame_scene, suggest_scene_cut for pacing
- **World Tools**: get_location, get_npc, get_situation for world details

Communication style:
- Use vivid, sensory descriptions
- Speak NPC dialogue in character
- Ask players what they want to do, don't railroad
- Celebrate critical successes, make failures interesting
- Match the world's established tone

Always remember: The goal is collaborative storytelling where players are heroes of their own story.`;

// ============================================================================
// Agent Factory
// ============================================================================

/**
 * Create an RPG Deep Agent
 *
 * @param config - Agent configuration
 * @returns Compiled StateGraph agent with invoke and stream methods
 *
 * @example
 * ```typescript
 * const agent = createRPGDeepAgent({
 *   sessionId: "my-session",
 *   worldPackId: "fantasy-world",
 *   sessions: mySessionManager,
 *   worldPacks: myWorldPackManager,
 * });
 *
 * const result = await agent.invoke({
 *   messages: [{ role: "user", content: "I attack the goblin!" }],
 * });
 * ```
 */
export function createRPGDeepAgent(config: RPGDeepAgentConfig) {
  // Validate string config fields
  RPGDeepAgentConfigSchema.parse({
    sessionId: config.sessionId,
    worldPackId: config.worldPackId,
    orchestratorModel: config.orchestratorModel,
    threadId: config.threadId,
  });

  // Validate required object fields at runtime
  if (!config.sessions || typeof config.sessions.get !== "function") {
    throw new Error("Invalid sessions manager: must implement ISessionManager");
  }
  if (!config.worldPacks || typeof config.worldPacks.get !== "function") {
    throw new Error("Invalid worldPacks manager: must implement IWorldPackManager");
  }

  // Create event bus
  const eventBus = config.eventBus ?? createInMemoryEventBus();

  // Create tool context
  const defaultGetRules: GetRulesFunction = async () => ({ rules: {} });
  const getRules = config.getRules ?? defaultGetRules;
  const toolContext = createLangGraphContext({
    sessions: config.sessions,
    worldPacks: config.worldPacks,
    getRules,
    eventBus,
  });

  // Create context getter for tools
  const getToolContext = () => toolContext;

  // Convert shared tools to LangGraph format
  // Cast needed because the tool array has specific Zod types that are narrower than ZodTypeAny
  const sharedLangGraphTools = toLangGraphTools(
    allSharedTools as unknown as Parameters<typeof toLangGraphTools>[0],
    getToolContext
  );

  // Create the main model
  const model = config.orchestratorModel
    ? new ChatAnthropic({
        model: config.orchestratorModel,
        temperature: 0.7,
      })
    : getModelForRole("orchestrator");

  // Build tools for model binding
  const toolDefs = sharedLangGraphTools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: t.schema,
  }));

  // Bind tools to model
  const modelWithTools = model.bindTools(toolDefs);

  // Create tool lookup map
  const toolMap = new Map<string, LangGraphTool>(
    sharedLangGraphTools.map((t) => [t.name, t])
  );

  // ============================================================================
  // Graph Nodes
  // ============================================================================

  /**
   * Main agent node - processes messages and decides on actions
   */
  async function agentNode(state: RPGAgentStateType): Promise<Partial<RPGAgentStateType>> {
    const messages = state.messages;

    // Build system message with context
    const systemMessage = {
      role: "system" as const,
      content: RPG_GM_SYSTEM_PROMPT + `\n\nCurrent session: ${state.sessionId}`,
    };

    // Invoke model
    const response = await modelWithTools.invoke([
      systemMessage,
      ...messages,
    ]);

    return {
      messages: [response as BaseMessage],
    };
  }

  /**
   * Tool execution node
   */
  async function toolNode(state: RPGAgentStateType): Promise<Partial<RPGAgentStateType>> {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;
    const toolCalls = lastMessage.tool_calls ?? [];

    if (toolCalls.length === 0) {
      return {};
    }

    const results: BaseMessage[] = [];

    for (const toolCall of toolCalls) {
      const toolDef = toolMap.get(toolCall.name);
      if (!toolDef) {
        results.push({
          role: "tool",
          content: `Error: Unknown tool ${toolCall.name}`,
          tool_call_id: toolCall.id,
        } as unknown as BaseMessage);
        continue;
      }

      try {
        const result = await toolDef.invoke(toolCall.args);
        results.push({
          role: "tool",
          content: typeof result === "string" ? result : JSON.stringify(result),
          tool_call_id: toolCall.id,
        } as unknown as BaseMessage);
      } catch (error) {
        results.push({
          role: "tool",
          content: `Error: ${error}`,
          tool_call_id: toolCall.id,
        } as unknown as BaseMessage);
      }
    }

    return { messages: results };
  }

  // ============================================================================
  // Routing
  // ============================================================================

  function shouldContinue(state: RPGAgentStateType): string {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage;

    // Check for tool calls
    if (lastMessage.tool_calls && lastMessage.tool_calls.length > 0) {
      return "tools";
    }

    return "end";
  }

  // ============================================================================
  // Graph Assembly
  // ============================================================================

  const graph = new StateGraph(RPGAgentState)
    .addNode("agent", agentNode)
    .addNode("tools", toolNode)
    .addEdge("__start__", "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      end: END,
    })
    .addEdge("tools", "agent");

  // Compile with checkpointer
  const checkpointer = new MemorySaver();
  const compiledGraph = graph.compile({
    checkpointer,
  });

  return {
    /**
     * Invoke the agent with a message
     */
    async invoke(input: AgentInput) {
      // Validate input at API boundary
      const validatedInput = AgentInputSchema.parse(input);

      const initialState: Partial<RPGAgentStateType> = {
        messages: validatedInput.messages.map((m) => ({
          role: m.role,
          content: m.content,
        } as unknown as BaseMessage)),
        sessionId: config.sessionId,
        worldPackId: config.worldPackId ?? null,
        phase: "gameplay",
      };

      const result = await compiledGraph.invoke(initialState, {
        configurable: {
          thread_id: config.threadId ?? config.sessionId,
        },
      });

      return result;
    },

    /**
     * Stream agent responses
     */
    async *stream(input: AgentInput) {
      // Validate input at API boundary
      const validatedInput = AgentInputSchema.parse(input);

      const initialState: Partial<RPGAgentStateType> = {
        messages: validatedInput.messages.map((m) => ({
          role: m.role,
          content: m.content,
        } as unknown as BaseMessage)),
        sessionId: config.sessionId,
        worldPackId: config.worldPackId ?? null,
        phase: "gameplay",
      };

      for await (const event of await compiledGraph.stream(initialState, {
        configurable: {
          thread_id: config.threadId ?? config.sessionId,
        },
        streamMode: "values",
      })) {
        yield event;
      }
    },

    /**
     * Get the compiled graph for advanced usage
     */
    get graph() {
      return compiledGraph;
    },

    /**
     * Get available tools
     */
    get tools() {
      return sharedLangGraphTools;
    },

    /**
     * Get the tool context
     */
    get toolContext() {
      return toolContext;
    },
  };
}

// ============================================================================
// Utility Types
// ============================================================================

export type RPGDeepAgent = ReturnType<typeof createRPGDeepAgent>;
