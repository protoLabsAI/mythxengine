/**
 * Session tools - session management and notes
 *
 * This file bridges shared tools to the MCP server by:
 * 1. Using the shared tool definitions from @rpg-mcp/tools
 * 2. Adapting them to MCPToolEntry format via the MCP adapter
 * 3. Providing the required ToolContext from the MCP server's state
 */

import type { MCPToolEntry, ToolContext } from "@rpg-mcp/types";
import {
  sessionTools as sharedSessionTools,
  notesTools as sharedNotesTools,
  toMCPTools,
  createMCPContext,
  type AnySharedTool,
} from "@rpg-mcp/tools";
import { sessionManager } from "../state/manager.js";
import { worldPackManager } from "../state/worldpacks.js";
import { getRulesForSession } from "../state/rules.js";

/**
 * Create the MCP context for session tools
 */
function createSessionToolContext(): ToolContext {
  return createMCPContext({
    sessions: sessionManager,
    worldPacks: worldPackManager,
    getRules: getRulesForSession,
  });
}

/**
 * Adapted session and notes tools for MCP server
 */
const sessionMCPTools = toMCPTools(
  sharedSessionTools as unknown as AnySharedTool[],
  createSessionToolContext()
);

const notesMCPTools = toMCPTools(
  sharedNotesTools as unknown as AnySharedTool[],
  createSessionToolContext()
);

export const sessionTools: MCPToolEntry[] = [
  ...sessionMCPTools,
  ...notesMCPTools,
];

// Re-export individual tools for backward compatibility
function getToolOrThrow(name: string): MCPToolEntry {
  const tool = sessionTools.find((t) => t.name === name);
  if (!tool) {
    throw new Error(
      `Missing tool: ${name}. Available: ${sessionTools.map((t) => t.name).join(", ")}`
    );
  }
  return tool;
}

export const createSessionTool = getToolOrThrow("create_session");
export const getSessionTool = getToolOrThrow("load_session");
export const listSessionsTool = getToolOrThrow("list_sessions");
export const addNoteTool = getToolOrThrow("add_note");
export const searchNotesTool = getToolOrThrow("search_notes");
// Note: delete_session not yet migrated to shared tools
