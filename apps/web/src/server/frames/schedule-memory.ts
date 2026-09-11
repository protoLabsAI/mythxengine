/**
 * Frame memory's one Next-specific piece: running a pass after the
 * response has gone out, via next/server's `after()`.
 *
 * Kept apart from ./memory.ts on purpose. The turn executor imports its
 * replay window from memory.ts, and the executor is the planned
 * host-neutral GM-turn port (#664) — it must not pull Next into its
 * import graph. Only the frame turn route imports this module; a host
 * without Next calls `compactFrameMemory` itself.
 */

import { after } from "next/server";
import { compactFrameMemory } from "./memory";

/**
 * Run a frame-memory pass after the response has gone out. The frame
 * turn route calls this once a turn has committed its frame; any other
 * path that commits frames must call it the same way. Never throws —
 * memory is best effort, and a committed turn still answers 200.
 */
export function scheduleFrameMemory(sessionId: string): void {
  try {
    after(async () => {
      try {
        const pass = await compactFrameMemory(sessionId);
        if (pass.completed.length > 0 || pass.failed.length > 0) {
          console.log(
            `[frame-memory] session=${sessionId} paged=${pass.completed.length} failed=${pass.failed.length}`
          );
        }
      } catch (err) {
        console.error(`[frame-memory] pass failed for session ${sessionId} (non-fatal):`, err);
      }
    });
  } catch (err) {
    console.error(`[frame-memory] could not schedule a pass for session ${sessionId}:`, err);
  }
}
