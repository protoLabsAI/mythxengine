/**
 * @rpg-mcp/agents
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

// Graph builder and state types
export * from "./graph/index.js";

// Interrupt coordinator
export {
  getInterruptPattern,
  resolveTargetPlayers,
  getDefaultResponse,
  getTimeoutNarration,
  getAiAutoResponse,
  canAutoResolve,
  INTERRUPT_PATTERNS,
  TIMEOUT_DEFAULTS,
  type InterruptType,
  type InterruptPattern,
  type InterruptRequest,
  type InterruptResponse,
  type PlayerInfo,
  type CoordinateInterruptOptions,
} from "./interrupt-coordinator.js";

// Main agent factory
export {
  createRPGDeepAgent,
  detectGamePhase,
  type GamePhase,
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
