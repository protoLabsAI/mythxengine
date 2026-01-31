/**
 * World Generation State Graph Builder
 *
 * Constructs the LangGraph StateGraph for world generation.
 * Similar to the RPG agent graph but specialized for content generation workflow.
 */

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { RunnableConfig } from "@langchain/core/runnables";
import { AIMessage, HumanMessage, type BaseMessageLike } from "@langchain/core/messages";
import { MemorySaver, START, StateGraph, END, Annotation } from "@langchain/langgraph";
import type { ISessionManager, IWorldPackManager, ToolContext } from "@rpg-mcp/types";
import {
  allSharedTools,
  createLangGraphContext,
  createInMemoryEventBus,
} from "@rpg-mcp/tools";
import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";
import { toStructuredTools, filterTools } from "../tools/adapter.js";
import { ChatAnthropic } from "@langchain/anthropic";
import { ToolMessage } from "@langchain/core/messages";
import { DEFAULT_MODELS } from "../config/llm-config.js";
import type { DynamicStructuredTool } from "@langchain/core/tools";
import { CopilotKitPropertiesAnnotation } from "./state.js";
import { copilotkitEmitState } from "@copilotkit/sdk-js/langgraph";

// ============================================================================
// State Definition
// ============================================================================

/**
 * World Generation State Annotation
 * Extends CopilotKitPropertiesAnnotation for frontend state streaming
 */
export const WorldGenStateAnnotation = Annotation.Root({
  // CopilotKit properties (includes messages)
  ...CopilotKitPropertiesAnnotation.spec,

  // Initialization flag
  initialized: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),

  // Generation context
  sessionId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  campaignSeed: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  tier: Annotation<"small" | "medium" | "large">({
    reducer: (_, next) => next,
    default: () => "medium",
  }),

  // Progress tracking (streamed to frontend via copilotkitEmitState)
  phase: Annotation<"idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error">({
    reducer: (_, next) => next,
    default: () => "idle",
  }),
  progress: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  worldId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  error: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
});

export type WorldGenState = typeof WorldGenStateAnnotation.State;

// ============================================================================
// Configuration
// ============================================================================

export const WorldGenGraphConfigSchema = z.object({
  sessionManager: z.object({
    get: z.function(),
    getOrCreate: z.function(),
    save: z.function(),
  }).passthrough(),
  worldPackManager: z.object({
    get: z.function(),
    save: z.function(),
    list: z.function(),
  }).passthrough(),
});

export interface WorldGenGraphConfig {
  sessionManager: ISessionManager;
  worldPackManager: IWorldPackManager;
}

// ============================================================================
// Constants
// ============================================================================

/**
 * All tools the world gen agent can use
 */
const WORLD_GEN_TOOLS = [
  // Seed generation
  "generate_world_seed",
  "save_generation_result",
  // Content generation (Wave 1)
  "generate_archetypes",
  "generate_monsters",
  "generate_items",
  "generate_encounters",
  "generate_locations",
  "generate_npcs",
  "generate_narrative",
  // Content generation (Wave 2)
  "generate_situations",
  "generate_arcs",
  // Assembly
  "assemble_world_pack",
  // Session management
  "load_session",
  "create_session",
] as const;

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Parse configuration from messages or config
 */
function parseConfig(
  state: WorldGenState,
  config: RunnableConfig
): { sessionId: string; campaignSeed: string; tier: "small" | "medium" | "large" } {
  // Prefer config.configurable over state values (allows runtime override)
  const configurable = config.configurable as Record<string, unknown> | undefined;

  let sessionId = (configurable?.thread_id as string | undefined) ?? state.sessionId;
  let campaignSeed = (configurable?.campaign_seed as string | undefined) ?? state.campaignSeed;
  let tier = (configurable?.tier as "small" | "medium" | "large" | undefined) ?? state.tier;

  // Parse from messages as last resort
  if (!sessionId || !campaignSeed) {
    for (const msg of state.messages) {
      const content = typeof msg === "string" ? msg : (msg as { content?: string }).content;
      if (typeof content === "string") {
        // Look for "Generate a complete world pack from this concept: <seed>"
        const seedMatch = content.match(/from this concept:\s*(.+)/i);
        if (seedMatch && !campaignSeed) {
          campaignSeed = seedMatch[1].trim();
        }
      }
    }
  }

  if (!sessionId) {
    sessionId = randomUUID();
    console.log("[worldGen] Generated session ID:", sessionId);
  }

  if (!campaignSeed) {
    throw new Error("No campaign seed provided. Include it in messages or config.configurable.campaign_seed");
  }

  return { sessionId, campaignSeed, tier: tier ?? "medium" };
}

// ============================================================================
// Node Factories
// ============================================================================

/**
 * Create the world gen agent node
 */
function createWorldGenAgentNode(
  _graphConfig: WorldGenGraphConfig,
  _toolContext: ToolContext,
  tools: ReturnType<typeof toStructuredTools>
) {
  // Create the LLM with tools - use smart model from centralized config
  const model = new ChatAnthropic({
    model: DEFAULT_MODELS.smart,
    temperature: 0.7,
  }).bindTools(tools);

  return async function worldGenAgentNode(
    state: WorldGenState,
    config: RunnableConfig
  ): Promise<Partial<WorldGenState>> {
    console.log("[worldGenAgentNode] Processing state");
    console.log("[worldGenAgentNode] Phase:", state.phase);
    console.log("[worldGenAgentNode] Messages:", state.messages.length);

    // Parse configuration
    const { sessionId, campaignSeed, tier } = parseConfig(state, config);

    // Emit initial state to frontend
    await copilotkitEmitState(config, {
      phase: state.phase === "idle" ? "seed" : state.phase,
      progress: state.progress || 10,
      sessionId,
      campaignSeed,
      error: null,
    });

    // Build system prompt if not initialized
    let systemPrompt = "";
    if (!state.initialized) {
      try {
        const template = await getRawPrompt(PromptName.WorldGenCoordinator);
        systemPrompt = compileTemplate(template, {
          SESSION_ID: sessionId,
          CAMPAIGN_SEED: campaignSeed,
          TIER: tier,
        });
      } catch (e) {
        console.warn("[worldGenAgentNode] Could not load WorldGenCoordinator prompt, using fallback");
        systemPrompt = `You are a world generation coordinator. Generate a complete RPG world pack.

Session ID: ${sessionId}
Campaign Seed: ${campaignSeed}
Tier: ${tier}

## Workflow

1. First, call generate_world_seed with the session ID and campaign seed
2. Save the result with save_generation_result
3. Generate content in waves:
   - Wave 1: archetypes, monsters, items, encounters, locations, npcs, narrative
   - Wave 2: situations, arcs (these depend on wave 1)
4. Finally, call assemble_world_pack to create the final world pack

Always save each generation result before moving to the next step.`;
      }
    }

    // Build messages for the model
    const modelMessages: BaseMessageLike[] = [];

    // Add system message
    if (systemPrompt) {
      modelMessages.push(new HumanMessage(`[SYSTEM INSTRUCTIONS]\n${systemPrompt}`));
      modelMessages.push(new AIMessage("I understand. I will generate the world pack following the workflow."));
    }

    // Add conversation messages
    for (const msg of state.messages) {
      modelMessages.push(msg);
    }

    console.log("[worldGenAgentNode] Invoking model with", modelMessages.length, "messages");

    try {
      const response = await model.invoke(modelMessages);
      console.log("[worldGenAgentNode] Model response received");

      // Update phase based on progress
      let newPhase = state.phase;
      let newProgress = state.progress;

      // Check response for tool calls to determine phase
      const toolCalls = response.tool_calls ?? [];
      if (toolCalls.length > 0) {
        for (const call of toolCalls) {
          const toolName = call.name;
          if (toolName === "generate_world_seed") {
            newPhase = "seed";
            newProgress = 10;
          } else if (["generate_archetypes", "generate_monsters", "generate_items", "generate_encounters", "generate_locations", "generate_npcs", "generate_narrative"].includes(toolName)) {
            newPhase = "wave1";
            newProgress = Math.max(newProgress, 30);
          } else if (["generate_situations", "generate_arcs"].includes(toolName)) {
            newPhase = "wave2";
            newProgress = Math.max(newProgress, 70);
          } else if (toolName === "assemble_world_pack") {
            newPhase = "assembly";
            newProgress = 90;
          }
        }
      }

      // Emit updated state to frontend
      await copilotkitEmitState(config, {
        phase: newPhase,
        progress: newProgress,
        sessionId,
        campaignSeed,
        error: null,
      });

      return {
        messages: [response],
        initialized: true,
        sessionId,
        campaignSeed,
        tier,
        phase: newPhase,
        progress: newProgress,
      };
    } catch (error) {
      console.error("[worldGenAgentNode] Error:", error);
      const errorMsg = error instanceof Error ? error.message : "Unknown error";

      // Emit error state to frontend
      await copilotkitEmitState(config, {
        phase: "error",
        progress: state.progress,
        sessionId,
        campaignSeed,
        error: errorMsg,
      });

      return {
        messages: [new AIMessage(`Error: ${errorMsg}`)],
        phase: "error",
        error: errorMsg,
      };
    }
  };
}

/**
 * Route after agent node - continue if tool calls, end on error/completion
 */
function routeAfterAgent(state: WorldGenState): string {
  // Check for error state first - don't continue on errors
  if (state.phase === "error" || state.error) {
    console.log("[routeAfterAgent] Error detected, ending graph");
    return END;
  }

  const lastMessage = state.messages[state.messages.length - 1];
  const aiMessage = lastMessage as { tool_calls?: unknown[] };

  if (aiMessage.tool_calls && aiMessage.tool_calls.length > 0) {
    return "tools";
  }

  // Check if we're done
  if (state.phase === "assembly" || state.phase === "complete") {
    return END;
  }

  return END;
}

/**
 * Route after tools - always go back to agent
 */
function routeAfterTools(_state: WorldGenState): string {
  return "agent";
}

/**
 * Create a tool execution node that manually invokes tools
 *
 * We don't use the prebuilt ToolNode because it has strict input requirements
 * that don't work well with custom StateGraph annotations.
 */
function createToolExecutionNode(tools: DynamicStructuredTool[]) {
  // Create a map for quick tool lookup
  const toolMap = new Map(tools.map(t => [t.name, t]));

  return async function toolExecutionNode(
    state: WorldGenState,
    _config: RunnableConfig
  ): Promise<Partial<WorldGenState>> {
    console.log("[toolExecutionNode] Executing tools");
    console.log("[toolExecutionNode] Messages count:", state.messages.length);

    // Find the last AI message with tool calls
    const lastMessage = state.messages[state.messages.length - 1];
    const aiMessage = lastMessage as { tool_calls?: Array<{ name: string; args: Record<string, unknown>; id: string }> };

    if (!aiMessage.tool_calls || aiMessage.tool_calls.length === 0) {
      console.log("[toolExecutionNode] No tool calls found");
      return {};
    }

    console.log("[toolExecutionNode] Found", aiMessage.tool_calls.length, "tool calls");

    const toolMessages: ToolMessage[] = [];

    for (const toolCall of aiMessage.tool_calls) {
      const tool = toolMap.get(toolCall.name);

      if (!tool) {
        console.error(`[toolExecutionNode] Tool not found: ${toolCall.name}`);
        toolMessages.push(new ToolMessage({
          tool_call_id: toolCall.id,
          content: `Error: Tool "${toolCall.name}" not found`,
        }));
        continue;
      }

      try {
        console.log(`[toolExecutionNode] Invoking tool: ${toolCall.name}`);
        const result = await tool.invoke(toolCall.args);
        const resultStr = typeof result === "string" ? result : JSON.stringify(result);

        toolMessages.push(new ToolMessage({
          tool_call_id: toolCall.id,
          content: resultStr,
        }));
        console.log(`[toolExecutionNode] Tool ${toolCall.name} completed`);
      } catch (error) {
        console.error(`[toolExecutionNode] Tool ${toolCall.name} error:`, error);
        toolMessages.push(new ToolMessage({
          tool_call_id: toolCall.id,
          content: `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
        }));
      }
    }

    console.log("[toolExecutionNode] Returning", toolMessages.length, "tool messages");

    return {
      messages: toolMessages,
    };
  };
}

// ============================================================================
// Graph Builder
// ============================================================================

/**
 * Build the World Generation StateGraph
 */
export function buildWorldGenStateGraph(graphConfig: WorldGenGraphConfig) {
  // Validate config
  const validationResult = WorldGenGraphConfigSchema.safeParse(graphConfig);
  if (!validationResult.success) {
    throw new Error(
      `Invalid WorldGenGraphConfig: ${validationResult.error.errors.map(e => e.message).join(", ")}`
    );
  }

  // Create tool context
  const toolContext = createLangGraphContext({
    sessions: graphConfig.sessionManager,
    worldPacks: graphConfig.worldPackManager,
    getRules: async () => ({ rules: {} }),
    eventBus: createInMemoryEventBus(),
  });

  // Convert shared tools to structured tools
  const structuredTools = toStructuredTools(allSharedTools, () => toolContext);
  const worldGenTools = filterTools(structuredTools, WORLD_GEN_TOOLS as unknown as string[]);

  console.log(`[buildWorldGenStateGraph] Filtered ${worldGenTools.length} tools from ${structuredTools.length}`);

  // Build the graph - use wrapped tool node for state compatibility
  const workflow = new StateGraph(WorldGenStateAnnotation)
    .addNode("agent", createWorldGenAgentNode(graphConfig, toolContext, worldGenTools))
    .addNode("tools", createToolExecutionNode(worldGenTools))
    .addEdge(START, "agent")
    .addConditionalEdges("agent", routeAfterAgent, {
      tools: "tools",
      [END]: END,
    })
    .addConditionalEdges("tools", routeAfterTools, {
      agent: "agent",
    });

  // Compile with memory
  const memory = new MemorySaver();
  return workflow.compile({ checkpointer: memory });
}

/**
 * Create a pre-configured World Gen graph
 */
export function createWorldGenGraph(graphConfig: WorldGenGraphConfig) {
  const graph = buildWorldGenStateGraph(graphConfig);

  return {
    graph,
  };
}
