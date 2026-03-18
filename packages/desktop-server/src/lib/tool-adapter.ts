/**
 * AI SDK Tool Adapter
 *
 * Converts @rpg-mcp/tools SharedToolDefinition instances to Vercel AI SDK
 * tool() format. Ported from apps/web/src/lib/tool-adapter.ts.
 */

import { tool, type ToolSet } from "ai";
import type { z } from "zod";
import type { ToolContext } from "@rpg-mcp/types";

interface AnySharedTool {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (input: any, ctx: ToolContext) => Promise<unknown>;
  emits?: string[];
}

/**
 * Convert an array of shared tools to an AI SDK ToolSet.
 */
export function toAISDKTools(tools: readonly AnySharedTool[], ctx: ToolContext): ToolSet {
  const result: ToolSet = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      execute: async (input: unknown) => {
        const validated = t.inputSchema.parse(input);
        return t.handler(validated, ctx);
      },
    });
  }

  return result;
}
