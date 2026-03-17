/**
 * AI SDK Tool Adapter
 *
 * Converts @rpg-mcp/tools SharedToolDefinition[] to Vercel AI SDK v6 tool() format.
 * This enables allSharedTools to be used directly with streamText() in the /api/chat route.
 */

import { tool } from "ai";
import type { Tool } from "ai";
import type { SharedToolDefinition, ToolContext } from "@rpg-mcp/types";

/** Map of tool name → AI SDK Tool */
export type AISDKToolSet = Record<string, Tool>;

/**
 * Convert a list of SharedToolDefinition instances to AI SDK v6 tool() format.
 *
 * Each shared tool's Zod inputSchema is used directly as the AI SDK inputSchema.
 * The handler is wrapped to inject the ToolContext automatically.
 *
 * @param tools - Array of SharedToolDefinition (e.g. allSharedTools)
 * @param ctx - ToolContext providing sessions, worldPacks, eventBus, getRules
 * @returns Record of toolName → AI SDK Tool, ready for use in streamText({ tools })
 */
export function toAISDKTools(
  tools: SharedToolDefinition[],
  ctx: ToolContext
): AISDKToolSet {
  return Object.fromEntries(
    tools.map((sharedTool) => [
      sharedTool.name,
      tool({
        description: sharedTool.description,
        inputSchema: sharedTool.inputSchema,
        execute: async (args) => {
          return sharedTool.handler(args, ctx);
        },
      }),
    ])
  );
}
