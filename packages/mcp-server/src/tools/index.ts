/**
 * Tool exports and registry
 */

import type { MCPToolRegistry } from "@rpg-mcp/types";
import { diceTools } from "./dice.js";
import { characterTools } from "./characters.js";
import { sessionTools } from "./sessions.js";
import { combatTools } from "./combat.js";

/**
 * All available tools
 */
export const allTools = [
  ...diceTools,
  ...characterTools,
  ...sessionTools,
  ...combatTools,
];

/**
 * Create a tool registry from the tools array
 */
export function createToolRegistry(): MCPToolRegistry {
  const registry: MCPToolRegistry = new Map();

  for (const tool of allTools) {
    registry.set(tool.name, tool);
  }

  return registry;
}

// Re-export individual tool modules
export { diceTools } from "./dice.js";
export { characterTools } from "./characters.js";
export { sessionTools } from "./sessions.js";
export { combatTools } from "./combat.js";
