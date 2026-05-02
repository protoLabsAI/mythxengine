/**
 * @mythxengine/agents
 *
 * Deep Agents SDK integration for RPG MCP.
 */

// Re-export commonly used LangChain types for consumers
export { HumanMessage, AIMessage, ToolMessage } from "@langchain/core/messages";

// Configuration
export * from "./config/index.js";

// Tool adapters
export * from "./tools/index.js";

// Middleware
export * from "./middleware/index.js";

// Subagents
export * from "./subagents/index.js";

// State emission via EventBus
export {
  emitAgentState,
  noopEmitAgentState,
  AGENT_STATE_CHANGED,
  type AgentStatePayload,
} from "./state-emitter.js";

// Graph builder and state types
export * from "./graph/index.js";

// System prompt assembly — single source of truth shared between
// apps/web /api/chat (streamText) and apps/agent (createAgent)
export {
  buildSystemPrompt,
  buildSystemPromptParts,
  buildWorldGenSystemPrompt,
  detectGamePhase,
  type GamePhase,
  type BuildSystemPromptOptions,
  type SystemPromptParts,
} from "./system-prompt.js";

// Main agent factory
export {
  createRPGDeepAgent,
  type RPGDeepAgentConfig,
  type AgentInput,
  type RPGDeepAgent,
  RPGDeepAgentConfigSchema,
  AgentInputSchema,
} from "./rpg-deep-agent.js";

// World generation agent factory
export {
  createWorldGenAgent,
  type WorldGenAgentConfig,
  type WorldGenAgentInput,
  type WorldGenAgent,
  WorldGenAgentConfigSchema,
  WorldGenAgentInputSchema,
  WORLD_GEN_COORDINATOR_TOOLS,
} from "./world-gen-agent.js";

// OTel telemetry helpers — used by the host route to wrap world-gen runs
// in a parent span and to wrap the image-bake step. World-gen nodes use
// withLLMSpan + recordLLMUsage internally.
export {
  withWorldGenSpan,
  withImageBakeSpan,
  withLLMSpan,
  startChatTurnSpan,
  endChatTurnSpan,
  recordLLMUsage,
  type SpanMetadata,
} from "./telemetry.js";
