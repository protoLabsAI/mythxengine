/**
 * Tool Adapter for Deep Agents
 *
 * Converts shared tools to proper LangChain StructuredTool instances
 * that are compatible with the deepagents SDK.
 */

import { DynamicStructuredTool } from "@langchain/core/tools";
import type { z } from "zod";
import type { SharedToolDefinition, ToolContext } from "@mythxengine/types";
import { runToolHandler } from "@mythxengine/tools";

/**
 * Convert a shared tool to a LangChain DynamicStructuredTool
 *
 * @param sharedTool - The shared tool definition
 * @param getContext - Function to get the current tool context
 * @returns LangChain DynamicStructuredTool instance
 */
export function toStructuredTool<TInput extends z.ZodType, TOutput>(
  sharedTool: SharedToolDefinition<TInput, TOutput>,
  getContext: () => ToolContext
  // `func` returns the stringified handler result, so the tool's output type
  // (4th generic) is `string` — not the schema's parsed output type.
): DynamicStructuredTool<TInput, z.infer<TInput>, z.input<TInput>, string> {
  return new DynamicStructuredTool({
    name: sharedTool.name,
    description: sharedTool.description,
    schema: sharedTool.inputSchema,
    func: async (input: z.infer<TInput>): Promise<string> => {
      const ctx = getContext();
      const result = await runToolHandler(() => sharedTool.handler(input, ctx), input, ctx);
      return typeof result === "string" ? result : JSON.stringify(result);
    },
  });
}

/**
 * Convert multiple shared tools to LangChain DynamicStructuredTools
 *
 * This function accepts any array of objects with name, description, inputSchema,
 * and handler properties. The handler is called with validated input from the schema.
 *
 * @param tools - Array of shared tool definitions
 * @param getContext - Function to get the current tool context
 * @returns Array of LangChain DynamicStructuredTool instances
 */
export function toStructuredTools(
  tools: ReadonlyArray<{
    readonly name: string;
    readonly description: string;
    readonly inputSchema: z.ZodTypeAny;
    readonly handler: (input: never, ctx: ToolContext) => Promise<unknown>;
  }>,
  getContext: () => ToolContext
): DynamicStructuredTool[] {
  return tools.map((t) => {
    return new DynamicStructuredTool({
      name: t.name,
      description: t.description,
      // Cast to z.ZodTypeAny to avoid TS2589 (excessively deep type instantiation) in tsgo
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      schema: t.inputSchema as any,
      func: async (input: Record<string, unknown>): Promise<string> => {
        const ctx = getContext();
        // Schema validates input at runtime, handler receives validated data
        const handler = t.handler as (input: unknown, ctx: ToolContext) => Promise<unknown>;
        const result = await runToolHandler(() => handler(input, ctx), input, ctx);
        return typeof result === "string" ? result : JSON.stringify(result);
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any) as DynamicStructuredTool;
  });
}

/**
 * Filter tools by name
 *
 * @param tools - Array of DynamicStructuredTools
 * @param allowedNames - Tool names to include
 * @returns Filtered array of tools
 */
export function filterTools(
  tools: DynamicStructuredTool[],
  allowedNames: readonly string[]
): DynamicStructuredTool[] {
  const nameSet = new Set(allowedNames);
  return tools.filter((t) => nameSet.has(t.name));
}
