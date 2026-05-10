/**
 * AI SDK Tool Adapter
 *
 * Converts @mythxengine/tools SharedToolDefinition instances to Vercel AI SDK v6
 * tool() format. Follows the same pattern as the MCP adapter in
 * packages/tools/src/adapters/mcp-adapter.ts.
 *
 * Shared tools use Zod schemas as single source of truth for input validation,
 * which maps directly to AI SDK tool inputSchema (FlexibleSchema accepts Zod).
 */

import { tool, type ToolSet } from "ai";
import type { z } from "zod";
import type { ToolContext, GateResult } from "@mythxengine/types";

/**
 * Relaxed shared tool interface to avoid TypeScript variance issues
 * with generic SharedToolDefinition types.
 *
 * Uses `any` for handler input to accept tools with concrete typed inputs
 * (e.g., `(input: { expression: string }) => ...`). The Zod schema provides
 * runtime validation, so type safety is maintained at the boundary.
 *
 * This matches the pattern used by the MCP adapter and tools/execute route.
 */
interface AnySharedTool {
  name: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (input: any, ctx: ToolContext) => Promise<unknown>;
  emits?: string[];
  /**
   * Optional pre-execution gate (mirrors cc-2.18 wrappedCanUseTool).
   * Runs after schema validation and before the handler. Denials
   * surface as `{ status: "denied", reason }` so the LLM gets a
   * structured tool result and can self-correct.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  gate?: (input: any, ctx: ToolContext) => Promise<GateResult> | GateResult;
}

/**
 * Convert an array of shared tools to an AI SDK ToolSet.
 *
 * The AI SDK streamText() expects tools as a Record keyed by tool name.
 * Each tool uses:
 * - description from the shared tool
 * - inputSchema from the shared tool's Zod schema (AI SDK v6 accepts Zod directly)
 * - execute that calls the shared tool's handler with the injected context
 *
 * @param tools - Array of shared tool definitions from @mythxengine/tools
 * @param ctx - The tool context to inject into all handlers
 * @returns ToolSet record of tool name to AI SDK Tool
 */
export function toAISDKTools(tools: readonly AnySharedTool[], ctx: ToolContext): ToolSet {
  const result: ToolSet = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      execute: async (input: unknown) => {
        const validated = t.inputSchema.parse(input);
        // Pre-execution gate. Denials short-circuit with a structured
        // tool result the LLM reads as `{ status: "denied", reason }`
        // — much friendlier than a thrown error, and the LLM can
        // self-correct on the next turn.
        if (t.gate) {
          const decision = await Promise.resolve(t.gate(validated, ctx));
          if (!decision.allow) {
            return { status: "denied", reason: decision.reason };
          }
        }
        return t.handler(validated, ctx);
      },
    });
  }

  return result;
}
