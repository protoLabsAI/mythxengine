/**
 * Lead/Clue Discovery Tools
 *
 * This file bridges shared tools to the MCP server by:
 * 1. Using the shared tool definitions from @rpg-mcp/tools
 * 2. Adapting them to MCPToolEntry format via the MCP adapter
 * 3. Providing the required ToolContext from the MCP server's state
 */

import type { MCPToolEntry, ToolContext } from "@rpg-mcp/types";
import {
  leadsTools as sharedLeadsTools,
  toMCPTools,
  createMCPContext,
  type AnySharedTool,
} from "@rpg-mcp/tools";
import { sessionManager } from "../state/manager.js";
import { worldPackManager } from "../state/worldpacks.js";
import { getRulesForSession } from "../state/rules.js";

/**
 * Create the MCP context for lead tools
 */
function createLeadToolContext(): ToolContext {
  return createMCPContext({
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: getRulesForSession,
  });
}

/**
 * Adapted lead tools for MCP server
 */
export const leadTools: MCPToolEntry[] = toMCPTools(
  sharedLeadsTools as unknown as AnySharedTool[],
  createLeadToolContext()
);

// Re-export individual tools for backward compatibility
function getToolOrThrow(name: string): MCPToolEntry {
  const tool = leadTools.find((t) => t.name === name);
  if (!tool) {
    throw new Error(
      `Missing tool: ${name}. Available: ${leadTools.map((t) => t.name).join(", ")}`
    );
  }
  return tool;
}

export const getAvailableLeadsTool = getToolOrThrow("get_available_leads");
export const revealLeadTool = getToolOrThrow("reveal_lead");
export const searchLeadsTool = getToolOrThrow("search_leads");
export const getDiscoveredLeadsTool = getToolOrThrow("get_discovered_leads");
export const suggestLeadOpportunityTool = getToolOrThrow("suggest_lead_opportunity");
