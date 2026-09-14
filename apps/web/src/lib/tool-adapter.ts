/** Convert shared tool definitions to AI SDK v6 tools. */
import { tool, type ToolExecutionOptions, type ToolSet } from "ai";
import type { ToolContext } from "@mythxengine/types";
import { dispatchSharedTool, type DispatchableSharedTool } from "./guarded-tool-dispatch";

/**
 * Only the transport shape lives here. All execution goes through the shared
 * schema, gate and lifecycle boundary so native adapters can reuse it too.
 */
export function toAISDKTools(
  tools: readonly DispatchableSharedTool[],
  ctx: ToolContext,
  executeTool?: (call: {
    toolCallId: string;
    tool: DispatchableSharedTool;
    input: unknown;
    execute: () => Promise<unknown>;
  }) => Promise<unknown>
): ToolSet {
  const result: ToolSet = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      execute: (input: unknown, options: ToolExecutionOptions) =>
        executeTool
          ? executeTool({
              toolCallId: options.toolCallId,
              tool: t,
              input,
              execute: () => dispatchSharedTool(t, input, ctx),
            })
          : dispatchSharedTool(t, input, ctx),
    });
  }

  return result;
}
