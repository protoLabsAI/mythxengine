/**
 * @rpg-mcp/tools
 *
 * Transport-agnostic shared tools for RPG MCP.
 * Works with both MCP server and LangGraph.
 */

// Re-export shared types from @rpg-mcp/types
export type {
  SharedToolDefinition,
  ToolContext,
  ISessionManager,
  IWorldPackManager,
  IEventBus,
  BusEvent,
  GetRulesFunction,
  IRulesContext,
  ToolResult,
} from "@rpg-mcp/types";
export { defineSharedTool, nullEventBus, toolResult } from "@rpg-mcp/types";

// Adapters
export * from "./adapters/index.js";

// Context factories
export * from "./context/index.js";

// Events
export * from "./events/index.js";

// Tool domains
export * from "./dice/index.js";
export * from "./sessions/index.js";
export * from "./worldpack/index.js";
export * from "./characters/index.js";
export * from "./time/index.js";
export * from "./notes/index.js";

// Aggregate all tools for convenience
import { diceTools } from "./dice/index.js";
import { sessionTools } from "./sessions/index.js";
import { worldpackTools } from "./worldpack/index.js";
import { characterTools } from "./characters/index.js";
import { timeTools } from "./time/index.js";
import { notesTools } from "./notes/index.js";

/**
 * All shared tools
 */
export const allSharedTools = [
  ...diceTools,
  ...sessionTools,
  ...worldpackTools,
  ...characterTools,
  ...timeTools,
  ...notesTools,
];
