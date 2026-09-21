/**
 * Tool handler boundary: a throw drops the session's cached snapshot (#828).
 *
 * Session managers hand every caller in a process the same live session
 * object, so tools in one turn see each other's saved changes without
 * stale-revision failures. The price: a tool that mutates that object and
 * then throws before saving leaves its half-applied changes in the cache,
 * and the next save by any tool would write them. Dropping the cache entry
 * on a throw makes the next read come from storage instead.
 *
 * This covers the sequential case. A tool running concurrently that already
 * holds the object can still save it, so a handler should still finish
 * everything that can fail before it mutates the session.
 *
 * It also covers only a throw. A handler that mutates the session and then
 * returns without saving leaves the change cached just the same, and the
 * next save writes it: a handler that changes the session must save it.
 */

import type { ToolContext } from "@mythxengine/types";

/**
 * The sessions a tool call may have touched: the host's and the input's.
 * Some transports overwrite the input's id with the host's; others don't,
 * so both are dropped when they differ.
 */
function sessionIdsOf(input: unknown, ctx: ToolContext): string[] {
  const fromInput = (input as { sessionId?: unknown } | null)?.sessionId;
  const ids = [ctx.sessionId, typeof fromInput === "string" ? fromInput : undefined];
  return [...new Set(ids.filter((id): id is string => typeof id === "string" && id !== ""))];
}

/**
 * Forget the cached snapshot of the call's session(s). Never throws: it
 * runs while a handler's own error is on its way out, and must not replace
 * that error (a context without a working `invalidate` just skips it).
 */
export function dropSessionSnapshot(input: unknown, ctx: ToolContext): void {
  for (const sessionId of sessionIdsOf(input, ctx)) {
    try {
      ctx.sessions.invalidate(sessionId);
    } catch {
      // Best effort: the handler's error is what the caller needs to see
    }
  }
}

/** Run a handler; if it throws, drop the session snapshot and rethrow. */
export async function runToolHandler<T>(
  run: () => Promise<T>,
  input: unknown,
  ctx: ToolContext
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    dropSessionSnapshot(input, ctx);
    throw err;
  }
}
