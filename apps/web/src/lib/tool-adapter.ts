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
  /** Optional pre-execution observation hook (cc-2.18 PreToolUse). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  preTool?: (input: any, ctx: ToolContext) => void | Promise<void>;
  /**
   * Optional post-execution transform hook (cc-2.18 PostToolUse).
   * `result` is `any` (rather than the handler's TOutput) so the
   * relaxed AnySharedTool can swallow the variance the same way it
   * does for `handler` — the typed SharedToolDefinition keeps the
   * proper TInput/TOutput when authoring.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  postTool?: (input: any, result: any, ctx: ToolContext) => unknown | Promise<unknown>;
}

/**
 * Cap and normalize a thrown error message before handing it back to
 * the LLM as a denial reason. Server logs keep the full text; the
 * model only sees a single-line, length-bounded slice.
 *
 * Why bound rather than redact: the whole point of returning a reason
 * is self-correction ("Session abc not found" → model retries with
 * the right ID). A fixed "tool handler error" string would reintroduce
 * the retry-loop bug. But fully-raw messages can carry filesystem
 * paths, connection strings, or stack-ish fragments — capping limits
 * how much of that surfaces if a wrapped error escapes its tool.
 */
const REASON_MAX_LENGTH = 200;
function sanitizeDenialReason(message: string): string {
  const collapsed = message.replace(/\s+/g, " ").trim();
  return collapsed.length > REASON_MAX_LENGTH
    ? `${collapsed.slice(0, REASON_MAX_LENGTH - 1)}…`
    : collapsed;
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
        // Defensive sessionId override. The model occasionally
        // fabricates placeholders ("session_01", "current_session_id")
        // or omits sessionId entirely, especially when running as a
        // subagent whose only context is the orchestrator's brief.
        // If the context carries an active sessionId, slot it in
        // before Zod validation — schemas that don't have sessionId
        // ignore the extra field (Zod default strips it).
        if (ctx.sessionId && typeof input === "object" && input !== null) {
          (input as Record<string, unknown>).sessionId = ctx.sessionId;
        }
        const validated = t.inputSchema.parse(input);
        // Lifecycle order (mirrors cc-2.18 QueryEngine):
        //   schema → gate → preTool → handler → postTool transform
        // gate can short-circuit; preTool/postTool errors are
        // swallowed so a buggy hook can't break the tool.
        if (t.gate) {
          const decision = await Promise.resolve(t.gate(validated, ctx));
          if (!decision.allow) {
            return { status: "denied", reason: decision.reason };
          }
        }
        if (t.preTool) {
          try {
            await Promise.resolve(t.preTool(validated, ctx));
          } catch (err) {
            console.warn(
              `[tool-adapter] preTool hook for "${t.name}" threw; continuing. Error: ${(err as Error).message}`
            );
          }
        }
        // Catch handler throws and surface them as the same
        // structured-denial shape gates use. Without this, a tool
        // that throws (e.g. start_situation_clock against a missing
        // situationId, getCharacter against a deleted PC) returns an
        // empty `{}` to the model, and the model — having no error
        // context to read — retries the exact same call repeatedly.
        // The fast-model exploration scenario looped 48 identical
        // start_situation_clock calls this way; with the denial
        // shape the model sees the reason and self-corrects.
        //
        // Sanitize the model-visible `reason`: collapse whitespace
        // and cap length. The full message still goes to server logs
        // for debugging. We deliberately keep meaningful content
        // (e.g. "Session abc not found") so the LLM can self-correct
        // — a fixed opaque string would reintroduce the retry loop.
        // The cap blunts the worst case (e.g. an ENOENT carrying a
        // full filesystem path) without losing the corrective signal.
        let handlerResult: unknown;
        try {
          handlerResult = await t.handler(validated, ctx);
        } catch (err) {
          const fullMessage = err instanceof Error ? err.message : String(err);
          console.warn(`[tool-adapter] handler for "${t.name}" threw: ${fullMessage}`);
          const reason = sanitizeDenialReason(fullMessage);
          return { status: "denied", reason };
        }
        if (t.postTool) {
          try {
            return await Promise.resolve(t.postTool(validated, handlerResult, ctx));
          } catch (err) {
            console.warn(
              `[tool-adapter] postTool hook for "${t.name}" threw; returning original handler result. Error: ${(err as Error).message}`
            );
          }
        }
        return handlerResult;
      },
    });
  }

  return result;
}
