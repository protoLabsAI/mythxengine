/**
 * RPG Deep Agent Factory
 *
 * Creates the main orchestration agent for RPG gameplay.
 * Uses langchain's createAgent with selective middleware to avoid filesystem tools.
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
import { allSharedTools, createLangGraphContext } from "@mythxengine/tools";
import {
  buildSystemPrompt,
  detectGamePhase,
  type BuildSystemPromptOptions,
  type GamePhase,
} from "./system-prompt.js";
import { toStructuredTools } from "./tools/adapter.js";
import { resolveModelString } from "./config/llm-config.js";
import { createLangfuseHandler } from "./langfuse.js";
import {
  createDeepRoleplaySubagent,
  createAiPlayerSubagent,
  filterToolsByName,
  DEEP_ROLEPLAY_TOOLS,
  AI_PLAYER_TOOLS,
  COORDINATOR_TOOLS,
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
  playMode: z.enum(["interactive", "auto"]).optional(),
});

/**
 * Subset of `BuildSystemPromptOptions` that callers can forward through this
 * factory. Defined inline so we don't widen the public surface to anything
 * the shared builder might add in the future without an explicit decision.
 */
type SharedPromptForwardedFields = Pick<
  BuildSystemPromptOptions,
  | "sessionSnapshot"
  | "worldSummary"
  | "actMessageCount"
  | "humanPlayers"
  | "aiCompanions"
  | "companionStates"
  | "pacingState"
>;

export interface RPGDeepAgentConfig extends SharedPromptForwardedFields {
  sessionId: string;
  worldPackId?: string;
  sessions: ISessionManager;
  worldPacks: IWorldPackManager;
  eventBus?: IEventBus;
  getRules?: GetRulesFunction;
  orchestratorModel?: string;
  threadId?: string;
  /** Current game phase (auto-detected if not provided) */
  phase?: GamePhase;
  /** Session tone for narration adaptation */
  tone?: string | null;
  /**
   * Play mode — when "auto", buildSystemPrompt loads the auto-mode rules.
   * If omitted, falls back to `session.playMode` from storage so auto
   * sessions on this transport behave the same as on /api/chat.
   */
  playMode?: "interactive" | "auto";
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

// Game phase detection and system prompt assembly live in ./system-prompt.js,
// the canonical leaf module shared with apps/web /api/chat. See that file
// for the single source of truth — both surfaces compose the same prompt.
// `GamePhase` and `detectGamePhase` are re-imported above and re-exported below.
export { detectGamePhase, type GamePhase } from "./system-prompt.js";

// ============================================================================
// Agent Factory
// ============================================================================

export async function createRPGDeepAgent(config: RPGDeepAgentConfig): Promise<RPGDeepAgent> {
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
    throw new Error("Invalid worldPacks manager: must implement IWorldPackManager");
  }

  // Use provided event bus (MCP server provides WebSocket EventBus)
  // All events go through WebSocket only - no eventCollector fallback
  if (!config.eventBus) {
    throw new Error(
      "RPG agent requires an eventBus (WebSocket EventBus). " +
        "Pass config.eventBus from the MCP server or LangGraph context."
    );
  }
  const eventBus = config.eventBus;
  const getRules: GetRulesFunction = config.getRules ?? (async () => ({ rules: {} }));

  const toolContext = createLangGraphContext({
    sessions: config.sessions,
    worldPacks: config.worldPacks,
    getRules,
    eventBus,
  });

  // Convert shared tools to DynamicStructuredTool instances
  const structuredTools = toStructuredTools(allSharedTools, () => toolContext);

  // Create subagents with filtered tools (async to load prompts from @mythxengine/prompts)
  // Note: GM Researcher is replaced by deterministic quick_research/batch_lookup tools
  const subagents: RPGSubAgent[] = await Promise.all([
    createDeepRoleplaySubagent(filterToolsByName(structuredTools, DEEP_ROLEPLAY_TOOLS)),
    createAiPlayerSubagent(filterToolsByName(structuredTools, AI_PLAYER_TOOLS)),
  ]);

  // Detect game phase + derive playMode from session if not in config.
  // Session is fetched once and reused so we don't double-hit storage.
  let phase = config.phase;
  let playMode = config.playMode;
  if (!phase || !playMode) {
    const session = await config.sessions.get(config.sessionId);
    if (!phase) phase = detectGamePhase(session, config.worldPackId);
    if (!playMode) {
      // Sessions store playMode as "interactive" | "auto"; preserve undefined
      // so buildSystemPrompt's default-interactive path stays intact.
      const sessionPlayMode = (session as { playMode?: string } | null)?.playMode;
      if (sessionPlayMode === "auto" || sessionPlayMode === "interactive") {
        playMode = sessionPlayMode;
      }
    }
  }

  // Build system prompt via the canonical shared assembly. Same code path
  // as apps/web /api/chat — keeps gameplay behavior identical across
  // surfaces. Optional rich-context fields are forwarded from config so
  // a caller wiring up a session lobby on this transport can pass them
  // through and get the full prompt parity that /api/chat already has.
  const systemPrompt = await buildSystemPrompt({
    sessionId: config.sessionId,
    worldPackId: config.worldPackId,
    phase,
    tone: config.tone,
    playMode,
    sessionSnapshot: config.sessionSnapshot,
    worldSummary: config.worldSummary,
    actMessageCount: config.actMessageCount,
    humanPlayers: config.humanPlayers,
    aiCompanions: config.aiCompanions,
    companionStates: config.companionStates,
    pacingState: config.pacingState,
  });
  console.log(
    `[createRPGDeepAgent] Game phase: ${phase}, Tone: ${config.tone ?? "none"}, PlayMode: ${playMode ?? "interactive"}`
  );

  // Filter tools for coordinator - it should only have delegation-capable tools
  // All RPG mechanics (combat, dice, characters) should be delegated to subagents
  const coordinatorTools = filterToolsByName(structuredTools, COORDINATOR_TOOLS);
  console.log(
    `[createRPGDeepAgent] Coordinator tools: ${coordinatorTools.length} (filtered from ${structuredTools.length})`
  );

  // Build middleware list - IMPORTANT: We intentionally do NOT include FilesystemMiddleware
  // The RPG agent should not have access to filesystem tools (ls, glob, grep, etc.)
  // We only include:
  // - todoListMiddleware: For task planning/tracking
  // - createSubAgentMiddleware: For delegating to specialized subagents
  // Agent state is emitted via EventBus (see state-emitter.ts), not middleware
  const subagentMiddleware = createSubAgentMiddleware({
    defaultModel: resolveModelString("orchestrator"),
    defaultTools: [],
    subagents,
  });

  const middleware = [todoListMiddleware(), subagentMiddleware];

  // Create agent using langchain's createAgent for fine-grained control
  // This avoids createDeepAgent which automatically includes filesystem middleware
  // Cast createAgent to any to avoid TS2589 (excessively deep type instantiation) in tsgo
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const agent = (createAgent as any)({
    model: config.orchestratorModel ?? resolveModelString("orchestrator"),
    systemPrompt,
    tools: coordinatorTools,
    middleware,
  }) as unknown as DeepAgentInstance;

  const langfuseHandler = createLangfuseHandler({
    name: "rpg-deep-agent",
    sessionId: config.sessionId,
    metadata: { phase, worldPackId: config.worldPackId },
  });
  const callbackConfig = langfuseHandler ? { callbacks: [langfuseHandler] } : {};

  return {
    async invoke(input: AgentInput): Promise<unknown> {
      const validated = AgentInputSchema.parse(input);
      return agent.invoke(
        { messages: validated.messages },
        { configurable: { thread_id: config.threadId ?? config.sessionId }, ...callbackConfig }
      );
    },

    async *stream(input: AgentInput): AsyncGenerator<unknown, void, unknown> {
      const validated = AgentInputSchema.parse(input);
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
      return structuredTools;
    },

    get toolContext(): ToolContext {
      return toolContext;
    },
  };
}
