/**
 * @rpg-mcp/agents
 *
 * Deep Agents SDK integration for RPG MCP.
 */

// Configuration
export * from "./config/index.js";

// Tool adapters
export * from "./tools/index.js";

// Middleware
export * from "./middleware/index.js";

// Subagents
export * from "./subagents/index.js";

// Main agent factory
export {
  createRPGDeepAgent,
  type RPGDeepAgentConfig,
  type AgentInput,
  type RPGDeepAgent,
  RPGDeepAgentConfigSchema,
  AgentInputSchema,
} from "./rpg-deep-agent.js";
