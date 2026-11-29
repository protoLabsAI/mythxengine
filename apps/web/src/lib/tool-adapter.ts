/** Convert shared tool definitions to AI SDK v6 tools. */
import { tool, type ToolExecutionOptions, type ToolSet } from "ai";
import { endChildSpan, setSpanIO, startChildSpan } from "@mythxengine/agents";
import type { ToolContext } from "@mythxengine/types";
import { dispatchSharedTool, type DispatchableSharedTool } from "./guarded-tool-dispatch";

/** Per-execution telemetry for a tool set, e.g. frame:tool during a frame turn. */
export interface ToolSpanOptions {
  /** Span name, e.g. "frame:tool". */
  name: string;
  /** Value recorded as the frame.phase attribute, e.g. "RESOLVE". */
  phase: string;
}

/** Attributes an executor may add to the call's tool span. */
export type ToolSpanAttributes = Record<string, string | number | boolean>;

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
    /** Set attributes on this call's tool span; a no-op without spanOptions. */
    annotateSpan?: (attrs: ToolSpanAttributes) => void;
  }) => Promise<unknown>,
  spanOptions?: ToolSpanOptions
): ToolSet {
  const result: ToolSet = {};

  for (const t of tools) {
    result[t.name] = tool({
      description: t.description,
      inputSchema: t.inputSchema,
      // The tool span is telemetry only (#863 phase 0) and opt-in: only the
      // frame turn passes spanOptions, so surfaces outside the frame loop
      // (e.g. world-gen chat) emit no frame-labelled spans. It ends on
      // success and on throw, and a thrown error is rethrown unchanged.
      execute: async (input: unknown, options: ToolExecutionOptions) => {
        const span = spanOptions
          ? startChildSpan(spanOptions.name, {
              "tool.name": t.name,
              "frame.phase": spanOptions.phase,
            })
          : null;
        // Args recorded at open so a call that dies mid-flight still shows
        // what the tool was asked to do; the result (or the error message
        // on a throw) lands on the way out.
        if (span) setSpanIO(span, { input });
        try {
          const output = await (executeTool
            ? executeTool({
                toolCallId: options.toolCallId,
                tool: t,
                input,
                execute: () => dispatchSharedTool(t, input, ctx),
                annotateSpan: (attrs) => span?.setAttributes(attrs),
              })
            : dispatchSharedTool(t, input, ctx));
          if (span) {
            setSpanIO(span, { output });
            endChildSpan(span, "ok");
          }
          return output;
        } catch (err) {
          if (span) {
            setSpanIO(span, { output: err instanceof Error ? err.message : String(err) });
            endChildSpan(span, err);
          }
          throw err;
        }
      },
    });
  }

  return result;
}
