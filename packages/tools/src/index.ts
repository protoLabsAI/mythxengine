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
export * from "./combat/index.js";
export * from "./turns/index.js";
export * from "./clocks/index.js";
export * from "./leads/index.js";
export * from "./relationships/index.js";
export * from "./generation/index.js";
export * from "./stress/index.js";
export * from "./inventory/index.js";
export * from "./investigation/index.js";
export * from "./portable-clues/index.js";

// Lookup utilities (deterministic replacement for GM Researcher)
export * from "./lookup/index.js";

// Aggregate all tools for convenience
import { diceTools } from "./dice/index.js";
import { sessionTools } from "./sessions/index.js";
import { worldpackTools } from "./worldpack/index.js";
import { characterTools } from "./characters/index.js";
import { timeTools } from "./time/index.js";
import { notesTools } from "./notes/index.js";
import { combatTools } from "./combat/index.js";
import { turnsTools } from "./turns/index.js";
import { clocksTools } from "./clocks/index.js";
import { leadsTools } from "./leads/index.js";
import { relationshipsTools } from "./relationships/index.js";
import { generationTools } from "./generation/index.js";
import { stressTools } from "./stress/index.js";
import { researchTools } from "./lookup/index.js";
import { investigationTools } from "./investigation/index.js";
import { portableClueTools } from "./portable-clues/index.js";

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
  ...combatTools,
  ...turnsTools,
  ...clocksTools,
  ...leadsTools,
  ...relationshipsTools,
  ...generationTools,
  ...stressTools,
  ...researchTools,
  ...investigationTools,
  ...portableClueTools,
];
