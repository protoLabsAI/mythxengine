/** Transport-neutral execution boundary for host-selected shared tools. */
import type { z } from "zod";
import type { ToolContext, GateResult } from "@mythxengine/types";
import { dropSessionSnapshot } from "@mythxengine/tools";

/**
 * Existential view of heterogeneous, trusted SharedToolDefinition instances.
 * Method signatures permit concrete handler/hook inputs without an `any`
 * escape hatch. Only dispatchSharedTool should call these methods: it parses
 * with the same definition's schema first and passes the same handler's result
 * to postTool. Author tools with defineSharedTool, not this erased view.
 *
 * This is not a registry or authorization boundary. The caller must select the
 * tool from its host-owned allowlist and supply its own trusted request context.
 */
export interface DispatchableSharedTool {
  name: string;
  description: string;
  inputSchema: z.ZodType<unknown>;
  handler(input: unknown, ctx: ToolContext): Promise<unknown>;
  emits?: string[];
  gate?(input: unknown, ctx: ToolContext): Promise<GateResult> | GateResult;
  preTool?(input: unknown, ctx: ToolContext): void | Promise<void>;
  postTool?(input: unknown, result: unknown, ctx: ToolContext): unknown | Promise<unknown>;
}

const REASON_MAX_LENGTH = 200;

/** Bounds diagnostic text for model self-correction; does not redact secrets. */
function sanitizeDenialReason(message: string): string {
  const collapsed = message.replace(/\s+/g, " ").trim();
  return collapsed.length > REASON_MAX_LENGTH
    ? `${collapsed.slice(0, REASON_MAX_LENGTH - 1)}…`
    : collapsed;
}

/** Logging a failed observation hook must not turn that failure into a rejection. */
function hookFailureMessage(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return "Unprintable thrown value";
  }
}

/**
 * Would `dispatchSharedTool` get past schema and gate for this call? Runs
 * only those two read-only steps, on a copy of the input, so a host can ask
 * before deciding to defer a call (stakes confirm holds only a call that
 * would run). A schema failure is a refusal.
 */
export async function checkSharedToolGate(
  t: DispatchableSharedTool,
  input: unknown,
  ctx: ToolContext
): Promise<GateResult> {
  const copy = typeof input === "object" && input !== null ? structuredClone(input) : input;
  if (ctx.sessionId && typeof copy === "object" && copy !== null) {
    (copy as Record<string, unknown>).sessionId = ctx.sessionId;
  }
  const parsed = t.inputSchema.safeParse(copy);
  if (!parsed.success) return { allow: false, reason: parsed.error.message };
  return t.gate ? Promise.resolve(t.gate(parsed.data, ctx)) : { allow: true };
}

/**
 * Preserve the GM tool lifecycle across transports:
 * host session override → schema → gate → preTool → handler → postTool.
 * Validation and gate errors reject; handler errors become bounded denials;
 * observation/transform hook failures are logged and do not break execution.
 *
 * Input sessionId is overwritten in place, matching the existing AI SDK
 * adapter. This intentionally happens before validation; object schemas
 * without sessionId strip the extra field by default.
 */
export async function dispatchSharedTool(
  t: DispatchableSharedTool,
  input: unknown,
  ctx: ToolContext
): Promise<unknown> {
  if (ctx.sessionId && typeof input === "object" && input !== null) {
    (input as Record<string, unknown>).sessionId = ctx.sessionId;
  }
  const validated = t.inputSchema.parse(input);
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
        `[tool-adapter] preTool hook for "${t.name}" threw; continuing. Error: ${hookFailureMessage(err)}`
      );
    }
  }
  let handlerResult: unknown;
  try {
    handlerResult = await t.handler(validated, ctx);
  } catch (err) {
    // The handler may have mutated the shared session snapshot before
    // throwing; discard it so the next read comes from storage and no
    // concurrent holder can save it (#828, #832).
    dropSessionSnapshot(validated, ctx);
    // Keep corrective detail (e.g. a missing entity ID) rather than returning
    // an empty tool result that leads the model to repeat an identical call.
    // Preserve the existing log prefix and full server-side diagnostic.
    const fullMessage = err instanceof Error ? err.message : String(err);
    console.warn(`[tool-adapter] handler for "${t.name}" threw: ${fullMessage}`);
    return { status: "denied", reason: sanitizeDenialReason(fullMessage) };
  }
  if (t.postTool) {
    try {
      return await Promise.resolve(t.postTool(validated, handlerResult, ctx));
    } catch (err) {
      console.warn(
        `[tool-adapter] postTool hook for "${t.name}" threw; returning original handler result. Error: ${hookFailureMessage(err)}`
      );
    }
  }
  return handlerResult;
}
