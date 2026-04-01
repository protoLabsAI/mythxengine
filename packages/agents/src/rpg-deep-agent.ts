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
} from "@rpg-mcp/types";
import { allSharedTools, createLangGraphContext } from "@rpg-mcp/tools";
import { getRawPrompt, compileTemplate, PromptName } from "@rpg-mcp/prompts";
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
  /** Current game phase (auto-detected if not provided) */
  phase?: GamePhase;
  /** Session tone for narration adaptation */
  tone?: string | null;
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
// Game Phase Detection
// ============================================================================

/**
 * Game phases for prompt injection
 */
export type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

/**
 * Detect the current game phase from session state
 */
export function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): GamePhase {
  if (!session) {
    return "session-selection";
  }

  if (!worldPackId) {
    return "world-creation";
  }

  const characterCount = Object.keys(session.characters).length;
  if (characterCount === 0) {
    return "character-creation";
  }

  return "gameplay";
}

// ============================================================================
// System Prompt Loading
// ============================================================================

/**
 * Load phase-specific prompt content
 */
async function loadPhasePrompt(phase: GamePhase): Promise<string | null> {
  switch (phase) {
    case "session-selection":
      return getRawPrompt(PromptName.PhaseSessionSelection);
    case "gameplay":
      return getRawPrompt(PromptName.PhaseGameplay);
    default:
      // No phase-specific prompt for world-creation or character-creation
      // These phases use the base system prompt
      return null;
  }
}

/**
 * Load tone guidance prompt if a tone is specified
 */
async function loadToneGuidance(tone: string | null): Promise<string | null> {
  if (!tone) return null;

  const toneTemplate = await getRawPrompt(PromptName.ToneGuidance);

  // Map tone names to template variables
  const toneMap: Record<string, string> = {
    dark: "TONE_DARK",
    "dark / gritty": "TONE_DARK",
    heroic: "TONE_HEROIC",
    "heroic / adventure": "TONE_HEROIC",
    comedy: "TONE_COMEDY",
    "comedy / lighthearted": "TONE_COMEDY",
    mystery: "TONE_MYSTERY",
    "mystery / noir": "TONE_MYSTERY",
    horror: "TONE_HORROR",
  };

  const toneLower = tone.toLowerCase();
  const toneVar = toneMap[toneLower] ?? "TONE_HEROIC";

  // Build variables for template
  const variables: Record<string, string | boolean> = {
    TONE: tone,
    TONE_DARK: toneVar === "TONE_DARK",
    TONE_HEROIC: toneVar === "TONE_HEROIC",
    TONE_COMEDY: toneVar === "TONE_COMEDY",
    TONE_MYSTERY: toneVar === "TONE_MYSTERY",
    TONE_HORROR: toneVar === "TONE_HORROR",
  };

  return compileTemplate(toneTemplate, variables);
}

/**
 * Load and compile the system prompt from @rpg-mcp/prompts
 * Composes: base system + phase prompt + tone guidance + assist mode (if applicable)
 */
async function loadSystemPrompt(
  sessionId: string,
  worldPackId?: string,
  phase?: GamePhase,
  tone?: string | null
): Promise<string> {
  // Load base system prompt
  const baseTemplate = await getRawPrompt(PromptName.DeepAgentSystem);
  let systemPrompt = compileTemplate(baseTemplate, {
    SESSION_ID: sessionId,
    WORLD_PACK_ID: worldPackId ?? "none",
  });

  // Add phase-specific prompt
  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) {
      systemPrompt += "\n\n---\n\n" + phasePrompt;
    }

    // Add scene pacing instructions during gameplay
    if (phase === "gameplay") {
      const scenePacingPrompt = await getRawPrompt("RPG MCP Scene Pacing");
      systemPrompt += "\n\n---\n\n" + scenePacingPrompt;
    }
  }

  // Add action rendering and player interaction guidelines for all interactive phases
  // Action rendering explains the three output channels (chat, display actions, interactive actions)
  // Player interaction details the interactive frontend actions that block until player responds
  if (phase === "gameplay" || phase === "character-creation") {
    const actionRenderingPrompt = await getRawPrompt("RPG MCP Action Rendering");
    systemPrompt += "\n\n---\n\n" + actionRenderingPrompt;

    const playerInteractionPrompt = await getRawPrompt("RPG MCP Player Interaction");
    systemPrompt += "\n\n---\n\n" + playerInteractionPrompt;

    const engineFlowsPrompt = await getRawPrompt("RPG MCP Engine Flows");
    systemPrompt += "\n\n---\n\n" + engineFlowsPrompt;
  }

  // Add tone guidance
  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) {
      systemPrompt += "\n\n---\n\n" + toneGuidance;
    }
  }

  // Add image generation guidelines during gameplay
  if (phase === "gameplay") {
    const imageGenPrompt = await getRawPrompt("RPG MCP Image Generation");
    systemPrompt += "\n\n---\n\n" + imageGenPrompt;
  }

  // Always add assist mode instructions (enables AI collaboration)
  const assistModePrompt = await getRawPrompt(PromptName.AssistMode);
  systemPrompt += "\n\n---\n\n" + assistModePrompt;

  return systemPrompt;
}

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

  // Create subagents with filtered tools (async to load prompts from @rpg-mcp/prompts)
  // Note: GM Researcher is replaced by deterministic quick_research/batch_lookup tools
  const subagents: RPGSubAgent[] = await Promise.all([
    createDeepRoleplaySubagent(filterToolsByName(structuredTools, DEEP_ROLEPLAY_TOOLS)),
    createAiPlayerSubagent(filterToolsByName(structuredTools, AI_PLAYER_TOOLS)),
  ]);

  // Detect game phase if not provided
  let phase = config.phase;
  if (!phase) {
    // Try to load session to detect phase
    const session = await config.sessions.get(config.sessionId);
    phase = detectGamePhase(session, config.worldPackId);
  }

  // Load system prompt from @rpg-mcp/prompts (with Langfuse tracking and phase/tone injection)
  const systemPrompt = await loadSystemPrompt(
    config.sessionId,
    config.worldPackId,
    phase,
    config.tone
  );
  console.log(`[createRPGDeepAgent] Game phase: ${phase}, Tone: ${config.tone ?? "none"}`);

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
