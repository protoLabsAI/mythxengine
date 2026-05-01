/**
 * World Generation Orchestration Agent Factory
 *
 * Creates an orchestration agent for world generation.
 * Uses langchain's createAgent with subagent middleware to delegate
 * parallel content generation to content-generator subagents.
 *
 * Two-wave parallel generation:
 * - Wave 1: 7 parallel generators (archetypes, monsters, items, encounters, locations, npcs, narrative)
 * - Wave 2: 2 parallel generators (situations, arcs) - depends on locations/NPCs from wave 1
 */

// Use createAgent from langchain for fine-grained middleware control
import { createAgent, todoListMiddleware } from "langchain";
// Import subagent middleware from deepagents (but NOT filesystem middleware)
import { createSubAgentMiddleware } from "deepagents";

import type { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  GetRulesFunction,
} from "@mythxengine/types";
import { allSharedTools, createLangGraphContext, createInMemoryEventBus } from "@mythxengine/tools";
import { getRawPrompt, compileTemplate, PromptName } from "@mythxengine/prompts";
import { toStructuredTools, filterTools } from "./tools/adapter.js";
import { resolveModelString } from "./config/llm-config.js";
import { createLangfuseHandler } from "./langfuse.js";
import {
  createContentGeneratorSubagent,
  CONTENT_GENERATOR_TOOLS,
  type RPGSubAgent,
} from "./subagents/index.js";

// ============================================================================
// Configuration
// ============================================================================

export const WorldGenAgentConfigSchema = z.object({
  sessionId: z.string().min(1, "sessionId is required"),
  campaignSeed: z.string().min(1, "campaignSeed is required"),
  tier: z.enum(["small", "medium", "large"]).optional(),
  orchestratorModel: z.string().optional(),
  threadId: z.string().optional(),
});

export interface WorldGenAgentConfig {
  /** Session ID to store generation results */
  sessionId: string;
  /** Creative concept for the world (e.g., "noir detective in steampunk city") */
  campaignSeed: string;
  /** World size tier (default: medium) */
  tier?: "small" | "medium" | "large";
  /** Session manager for persistence */
  sessions: ISessionManager;
  /** World pack manager for saving results */
  worldPacks: IWorldPackManager;
  /** Optional event bus for streaming updates */
  eventBus?: IEventBus;
  /** Optional rules context getter */
  getRules?: GetRulesFunction;
  /** Orchestrator model (default: claude-opus-4-6) */
  orchestratorModel?: string;
  /** Thread ID for conversation persistence */
  threadId?: string;
}

export const WorldGenAgentInputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.string(),
        content: z.string(),
      })
    )
    .min(1, "At least one message is required"),
});

export type WorldGenAgentInput = z.infer<typeof WorldGenAgentInputSchema>;

// ============================================================================
// Return Type Interface
// ============================================================================

/**
 * Simplified interface for the internal agent instance
 */
interface AgentInstance {
  invoke(
    input: { messages: Array<{ role: string; content: string }> },
    config?: { configurable?: { thread_id?: string } }
  ): Promise<unknown>;
  stream(
    input: { messages: Array<{ role: string; content: string }> },
    config?: { configurable?: { thread_id?: string } }
  ): Promise<AsyncIterable<unknown>>;
}

export interface WorldGenAgent {
  invoke(input: WorldGenAgentInput): Promise<unknown>;
  stream(input: WorldGenAgentInput): AsyncGenerator<unknown, void, unknown>;
  readonly graph: unknown;
  readonly tools: DynamicStructuredTool[];
  readonly toolContext: ToolContext;
}

// ============================================================================
// Tool Name Lists
// ============================================================================

/**
 * Coordinator tools for world generation
 *
 * The coordinator:
 * 1. Generates the world seed directly (Phase 1)
 * 2. Delegates content generation to content-generator subagents (Phases 2-3)
 * 3. Assembles the final world pack (Phase 4)
 *
 * Note: The coordinator needs domain tools (generate_world_seed, assemble_world_pack)
 * because these are orchestration-level operations, not content generation.
 * Content generation is delegated to content-generator subagents.
 *
 * These must match tool names in @mythxengine/tools generation tools.
 */
export const WORLD_GEN_COORDINATOR_TOOLS = [
  // Seed generation (coordinator does this directly - sets up the world before delegation)
  "generate_world_seed",
  "save_generation_result",
  // Session management (for storing generation state)
  "load_session",
  // Recovery (coordinator manages overall workflow recovery)
  "resume_generation",
  // Assembly (coordinator assembles after all subagents complete)
  "assemble_world_pack",
] as const;

// ============================================================================
// System Prompt Loading
// ============================================================================

/**
 * Load and compile the world gen coordinator system prompt
 */
async function loadSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: string
): Promise<string> {
  const template = await getRawPrompt(PromptName.WorldGenCoordinator);
  return compileTemplate(template, {
    SESSION_ID: sessionId,
    CAMPAIGN_SEED: campaignSeed,
    TIER: tier,
  });
}

// ============================================================================
// Agent Factory
// ============================================================================

/**
 * Create a World Generation Orchestration Agent
 *
 * @param config - Configuration for the agent
 * @returns WorldGenAgent instance
 *
 * @example
 * ```ts
 * const agent = await createWorldGenAgent({
 *   sessionId: "gen-123",
 *   campaignSeed: "noir detective in a steampunk city",
 *   tier: "medium",
 *   sessions: fileSessionManager,
 *   worldPacks: fileWorldPackManager,
 * });
 *
 * const result = await agent.invoke({
 *   messages: [{ role: "user", content: "Generate the world" }],
 * });
 * ```
 */
export async function createWorldGenAgent(config: WorldGenAgentConfig): Promise<WorldGenAgent> {
  // Validate config
  WorldGenAgentConfigSchema.parse({
    sessionId: config.sessionId,
    campaignSeed: config.campaignSeed,
    tier: config.tier,
    orchestratorModel: config.orchestratorModel,
    threadId: config.threadId,
  });

  // Validate sessions manager implements required ISessionManager methods
  const requiredSessionMethods = ["get", "save", "list"] as const;
  for (const method of requiredSessionMethods) {
    if (!config.sessions || typeof config.sessions[method] !== "function") {
      throw new Error(`Invalid sessions manager: must implement ISessionManager.${method}()`);
    }
  }

  // Validate worldPacks manager implements required IWorldPackManager methods
  const requiredWorldPackMethods = ["get", "save", "list"] as const;
  for (const method of requiredWorldPackMethods) {
    if (!config.worldPacks || typeof config.worldPacks[method] !== "function") {
      throw new Error(`Invalid worldPacks manager: must implement IWorldPackManager.${method}()`);
    }
  }

  // Create tool context
  const eventBus = config.eventBus ?? createInMemoryEventBus();
  const getRules: GetRulesFunction = config.getRules ?? (async () => ({ rules: {} }));

  const toolContext = createLangGraphContext({
    sessions: config.sessions,
    worldPacks: config.worldPacks,
    getRules,
    eventBus,
  });

  // Convert shared tools to DynamicStructuredTool instances
  const structuredTools = toStructuredTools(allSharedTools, () => toolContext);

  // Create content-generator subagent with filtered tools
  const contentGeneratorTools = filterTools(
    structuredTools,
    CONTENT_GENERATOR_TOOLS as unknown as string[]
  );

  const subagents: RPGSubAgent[] = await Promise.all([
    createContentGeneratorSubagent(contentGeneratorTools),
  ]);

  // Load system prompt from @mythxengine/prompts
  const tier = config.tier ?? "medium";
  const systemPrompt = await loadSystemPrompt(config.sessionId, config.campaignSeed, tier);
  console.log(`[createWorldGenAgent] Session: ${config.sessionId}, Tier: ${tier}`);

  // Filter tools for coordinator
  const coordinatorTools = filterTools(
    structuredTools,
    WORLD_GEN_COORDINATOR_TOOLS as unknown as string[]
  );
  console.log(
    `[createWorldGenAgent] Coordinator tools: ${coordinatorTools.length} (filtered from ${structuredTools.length})`
  );

  // Build middleware list - IMPORTANT: We intentionally do NOT include FilesystemMiddleware
  // The world gen agent should not have access to filesystem tools
  // We only include:
  // - todoListMiddleware: For task planning/tracking
  // - createSubAgentMiddleware: For delegating to content-generator subagents
  // Agent state is emitted via EventBus (see state-emitter.ts), not middleware
  const subagentMiddleware = createSubAgentMiddleware({
    defaultModel: resolveModelString("orchestrator"),
    defaultTools: [],
    subagents,
  });

  const middleware = [todoListMiddleware(), subagentMiddleware];

  // Create agent using langchain's createAgent for fine-grained control
  // Cast createAgent to any to avoid TS2589 (excessively deep type instantiation) in tsgo
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const agent = (createAgent as any)({
    model: config.orchestratorModel ?? resolveModelString("orchestrator"),
    systemPrompt,
    tools: coordinatorTools,
    middleware,
  }) as unknown as AgentInstance;

  const langfuseHandler = createLangfuseHandler({
    name: "world-gen-agent",
    sessionId: config.sessionId,
    metadata: { tier, campaignSeed: config.campaignSeed },
  });
  const callbackConfig = langfuseHandler ? { callbacks: [langfuseHandler] } : {};

  return {
    async invoke(input: WorldGenAgentInput): Promise<unknown> {
      const validated = WorldGenAgentInputSchema.parse(input);
      return agent.invoke(
        { messages: validated.messages },
        { configurable: { thread_id: config.threadId ?? config.sessionId }, ...callbackConfig }
      );
    },

    async *stream(input: WorldGenAgentInput): AsyncGenerator<unknown, void, unknown> {
      const validated = WorldGenAgentInputSchema.parse(input);
      for await (const event of await agent.stream(
        { messages: validated.messages },
        { configurable: { thread_id: config.threadId ?? config.sessionId }, ...callbackConfig }
      )) {
        yield event;
      }
    },

    get graph(): unknown {
      return agent;
    },

    get tools(): DynamicStructuredTool[] {
      // Return only the coordinator's actual tools, not all shared tools
      return coordinatorTools;
    },

    get toolContext(): ToolContext {
      return toolContext;
    },
  };
}
