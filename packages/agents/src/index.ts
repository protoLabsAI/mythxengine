/**
 * @rpg-mcp/agents
 *
 * Deep Agents SDK integration for RPG MCP.
 * Provides orchestration harness for gameplay with:
 * - Main GM Deep Agent for narrative generation and session flow
 * - CompiledSubAgents for deterministic game mechanics (combat, travel, world-gen)
 * - LLM subagents for research, roleplay, and AI companions
 * - Category-based model selection by role
 */

// Configuration
export * from "./config/index.js";

// Subagents
export * from "./subagents/index.js";

// Main agent factory
export {
  createRPGDeepAgent,
  type RPGDeepAgentConfig,
  type AgentInput,
  RPGDeepAgentConfigSchema,
  AgentInputSchema,
} from "./rpg-deep-agent.js";
