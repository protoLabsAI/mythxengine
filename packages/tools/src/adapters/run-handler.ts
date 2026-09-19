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
 */

import type { ToolContext } from "@mythxengine/types";

/** The session a tool call is about: the host's, else the input's. */
function sessionIdOf(input: unknown, ctx: ToolContext): string | undefined {
  if (ctx.sessionId) return ctx.sessionId;
  const id = (input as { sessionId?: unknown } | null)?.sessionId;
  return typeof id === "string" && id !== "" ? id : undefined;
}

/** Forget the cached snapshot of the call's session, if it has one. */
export function dropSessionSnapshot(input: unknown, ctx: ToolContext): void {
  const sessionId = sessionIdOf(input, ctx);
  if (sessionId) ctx.sessions.invalidate(sessionId);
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
