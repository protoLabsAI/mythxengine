/**
 * Legacy MCP tools call their handlers directly rather than through the
 * shared tools' adapter, so they get the same boundary here: a throw drops
 * the session's snapshot (#828, #832). See `runToolHandler` in
 * `@mythxengine/tools` for why.
 */

import type { ISessionManager, MCPToolEntry } from "@mythxengine/types";

export function withSnapshotDrop(
  entry: MCPToolEntry,
  sessions: Pick<ISessionManager, "discard">
): MCPToolEntry {
  return {
    ...entry,
    handler: async (args) => {
      try {
        return await entry.handler(args);
      } catch (err) {
        const sessionId = (args as { sessionId?: unknown } | null | undefined)?.sessionId;
        if (typeof sessionId === "string" && sessionId !== "") {
          try {
            sessions.discard(sessionId);
          } catch {
            // Never mask the tool's own error
          }
        }
        throw err;
      }
    },
  };
}
