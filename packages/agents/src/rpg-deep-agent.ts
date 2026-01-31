/**
 * RPG Deep Agent Factory
 *
 * Creates the main orchestration agent for RPG gameplay using the deepagents SDK.
 */

import { createDeepAgent } from "deepagents";
// @ts-expect-error - CopilotKit SDK has incomplete type exports
import { copilotkitMiddleware } from "@copilotkit/sdk-js/langgraph";
import type { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import type {
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  GetRulesFunction,
} from "@rpg-mcp/types";
import {
  allSharedTools,
  createLangGraphContext,
  createInMemoryEventBus,
} from "@rpg-mcp/tools";
import {
  getRawPrompt,
  compileTemplate,
  PromptName,
} from "@rpg-mcp/prompts";
import { toStructuredTools } from "./tools/adapter.js";
import {
  createGmResearcherSubagent,
  createDeepRoleplaySubagent,
  createAiPlayerSubagent,
  filterToolsByName,
  GM_RESEARCHER_TOOLS,
  DEEP_ROLEPLAY_TOOLS,
  AI_PLAYER_TOOLS,
  type RPGSubAgent,
} from "./subagents/llm-subagents.js";

// ============================================================================
// Configuration
// ============================================================================

export const RPGDeepAgentConfigSchema = z.object({
  sessionId: z.string().min(1, "sessionId is required"),
  worldPackId: z.string().optional(),
  orchestratorModel: z.string().optional(),
  threadId: z.string().optional(),
});

export interface RPGDeepAgentConfig {
  sessionId: string;
  worldPackId?: string;
  sessions: ISessionManager;
  worldPacks: IWorldPackManager;
  eventBus?: IEventBus;
  getRules?: GetRulesFunction;
  orchestratorModel?: string;
  threadId?: string;
}

export const AgentInputSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.string(),
        content: z.string(),
      })
    )
    .min(1, "At least one message is required"),
});

export type AgentInput = z.infer<typeof AgentInputSchema>;

// ============================================================================
// Return Type Interface
// ============================================================================

/**
 * Simplified interface for the internal deepagent instance
 * Avoids complex generic type inference issues
 */
interface DeepAgentInstance {
  invoke(
    input: { messages: Array<{ role: string; content: string }> },
    config?: { configurable?: { thread_id?: string } }
  ): Promise<unknown>;
  stream(
    input: { messages: Array<{ role: string; content: string }> },
    config?: { configurable?: { thread_id?: string } }
  ): Promise<AsyncIterable<unknown>>;
}

export interface RPGDeepAgent {
  invoke(input: AgentInput): Promise<unknown>;
  stream(input: AgentInput): AsyncGenerator<unknown, void, unknown>;
  readonly graph: unknown;
  readonly tools: DynamicStructuredTool[];
  readonly toolContext: ToolContext;
}

// ============================================================================
// System Prompt Loading
// ============================================================================

/**
 * Load and compile the system prompt from @rpg-mcp/prompts
 * Falls back to local markdown if Langfuse is unavailable
 */
async function loadSystemPrompt(
  sessionId: string,
  worldPackId?: string
): Promise<string> {
  const template = await getRawPrompt(PromptName.DeepAgentSystem);
  return compileTemplate(template, {
    SESSION_ID: sessionId,
    WORLD_PACK_ID: worldPackId ?? "none",
  });
}

// ============================================================================
// Agent Factory
// ============================================================================

export async function createRPGDeepAgent(
  config: RPGDeepAgentConfig
): Promise<RPGDeepAgent> {
  // Validate config
  RPGDeepAgentConfigSchema.parse({
    sessionId: config.sessionId,
    worldPackId: config.worldPackId,
    orchestratorModel: config.orchestratorModel,
    threadId: config.threadId,
  });

  if (!config.sessions || typeof config.sessions.get !== "function") {
    throw new Error("Invalid sessions manager: must implement ISessionManager");
  }
  if (!config.worldPacks || typeof config.worldPacks.get !== "function") {
    throw new Error(
      "Invalid worldPacks manager: must implement IWorldPackManager"
    );
  }

  // Create tool context
  const eventBus = config.eventBus ?? createInMemoryEventBus();
  const getRules: GetRulesFunction =
    config.getRules ?? (async () => ({ rules: {} }));

  const toolContext = createLangGraphContext({
    sessions: config.sessions,
    worldPacks: config.worldPacks,
    getRules,
    eventBus,
  });

  // Convert shared tools to DynamicStructuredTool instances
  const structuredTools = toStructuredTools(allSharedTools, () => toolContext);

  // Create subagents with filtered tools (async to load prompts from @rpg-mcp/prompts)
  const subagents: RPGSubAgent[] = await Promise.all([
    createGmResearcherSubagent(
      filterToolsByName(structuredTools, GM_RESEARCHER_TOOLS)
    ),
    createDeepRoleplaySubagent(
      filterToolsByName(structuredTools, DEEP_ROLEPLAY_TOOLS)
    ),
    createAiPlayerSubagent(
      filterToolsByName(structuredTools, AI_PLAYER_TOOLS)
    ),
  ]);

  // Load system prompt from @rpg-mcp/prompts (with Langfuse tracking)
  const systemPrompt = await loadSystemPrompt(
    config.sessionId,
    config.worldPackId
  );

  // Create the deep agent configuration
  // Note: We pass subagents which extend SubAgent with required tools property
  const agentConfig = {
    model: config.orchestratorModel ?? "anthropic:claude-sonnet-4-5",
    systemPrompt,
    tools: structuredTools,
    subagents,
    middleware: [copilotkitMiddleware], // CopilotKit integration for frontend tools and context
    interruptOn: {
      create_character: true,
    },
  };

  // Create agent with explicit type to avoid TypeScript depth limit on complex generics
  // The createDeepAgent return type is extremely complex, so we cast to a simpler interface
  const agent = createDeepAgent(agentConfig) as unknown as DeepAgentInstance;

  return {
    async invoke(input: AgentInput): Promise<unknown> {
      const validated = AgentInputSchema.parse(input);
      return agent.invoke(
        { messages: validated.messages },
        { configurable: { thread_id: config.threadId ?? config.sessionId } }
      );
    },

    async *stream(input: AgentInput): AsyncGenerator<unknown, void, unknown> {
      const validated = AgentInputSchema.parse(input);
      for await (const event of await agent.stream(
        { messages: validated.messages },
        { configurable: { thread_id: config.threadId ?? config.sessionId } }
      )) {
        yield event;
      }
    },

    get graph(): unknown {
      return agent;
    },

    get tools(): DynamicStructuredTool[] {
      return structuredTools;
    },

    get toolContext(): ToolContext {
      return toolContext;
    },
  };
}
