/** Convert shared tool definitions to AI SDK v6 tools. */
import { tool, type ToolSet } from "ai";
import type { ToolContext } from "@mythxengine/types";
import { dispatchSharedTool, type DispatchableSharedTool } from "./guarded-tool-dispatch";

/**
 * Only the transport shape lives here. All execution goes through the shared
 * schema, gate and lifecycle boundary so native adapters can reuse it too.
 */
export function toAISDKTools(tools: readonly DispatchableSharedTool[], ctx: ToolContext): ToolSet {
  const result: ToolSet = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      execute: (input: unknown) => dispatchSharedTool(t, input, ctx),
    });
  }

  return result;
}
