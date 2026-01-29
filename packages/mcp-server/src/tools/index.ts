/**
 * Tool exports and registry
 */

import type { MCPToolRegistry } from "@rpg-mcp/types";
import { diceTools } from "./dice.js";
import { characterTools } from "./characters.js";
import { sessionTools } from "./sessions.js";
import { combatTools } from "./combat.js";
import { generationTools } from "./generation/index.js";
import { expansionTools } from "./expansion/index.js";
import { worldpackTools } from "./worldpack/index.js";
import { timeTools } from "./time.js";
import { playerTools } from "./players.js";
import { turnTools } from "./turns.js";

/**
 * All available tools
 */
export const allTools = [
  ...diceTools,
  ...characterTools,
  ...sessionTools,
  ...combatTools,
  ...timeTools,
  ...playerTools,
  ...turnTools,
  ...generationTools,
  ...expansionTools,
  ...worldpackTools,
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
export { generationTools } from "./generation/index.js";
export { expansionTools } from "./expansion/index.js";
export { worldpackTools } from "./worldpack/index.js";
export { timeTools } from "./time.js";
export { playerTools } from "./players.js";
export { turnTools } from "./turns.js";
