/**
 * Situation Clock Runtime Tools
 *
 * This file bridges shared tools to the MCP server by:
 * 1. Using the shared tool definitions from @rpg-mcp/tools
 * 2. Adapting them to MCPToolEntry format via the MCP adapter
 * 3. Providing the required ToolContext from the MCP server's state
 */

import type { MCPToolEntry, ToolContext } from "@rpg-mcp/types";
import {
  clocksTools as sharedClocksTools,
  toMCPTools,
  createMCPContext,
  type AnySharedTool,
} from "@rpg-mcp/tools";
import { sessionManager } from "../state/manager.js";
import { worldPackManager } from "../state/worldpacks.js";
import { getRulesForSession } from "../state/rules.js";

/**
 * Create the MCP context for clock tools
 */
function createClockToolContext(): ToolContext {
  return createMCPContext({
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: getRulesForSession,
  });
}

/**
 * Adapted clock tools for MCP server
 */
export const clockTools: MCPToolEntry[] = toMCPTools(
  sharedClocksTools as unknown as AnySharedTool[],
  createClockToolContext()
);

// Re-export individual tools for backward compatibility
function getToolOrThrow(name: string): MCPToolEntry {
  const tool = clockTools.find((t) => t.name === name);
  if (!tool) {
    throw new Error(
      `Missing tool: ${name}. Available: ${clockTools.map((t) => t.name).join(", ")}`
    );
  }
  return tool;
}

export const startSituationClockTool = getToolOrThrow("start_situation_clock");
export const tickClockTool = getToolOrThrow("tick_clock");
export const getActiveClocksTool = getToolOrThrow("get_active_clocks");
export const pauseClockTool = getToolOrThrow("pause_clock");
export const resumeClockTool = getToolOrThrow("resume_clock");
export const checkClockTriggersTool = getToolOrThrow("check_clock_triggers");
