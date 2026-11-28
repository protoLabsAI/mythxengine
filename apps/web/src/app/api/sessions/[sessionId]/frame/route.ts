/**
 * GET /api/sessions/:sessionId/frame
 *
 * Returns the GameFrame projection of the session's current persisted
 * state — the HUD half of the frame loop (party, clocks, combat,
 * location + pack scene art, scene type). Narration / dialogue / shop /
 * rest bands and GM-curated actions arrive via the turn flow, not this
 * route; see apps/web/src/server/frames/project.ts.
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * a no-store 401 otherwise, before the session is looked up or projected.
 *
 * A turn paused at DECIDE (`worldState.pendingTurn`, #863 Phase 1, S3) also
 * ships as `pending: { requestId, awaiting, beats, answer? }`, read in the
 * same revision-checked attempt as the frame, so a reload lands back on the
 * decision. `answer` is present once the decision was answered (its tool ran)
 * but NARRATE has not committed the turn, so the client knows the decision is
 * already taken and only the recorded choice can resume it (a recorded accept,
 * which ran no tool, may still be replaced by a push or resist). A stored pendingTurn that fails its schema is logged and omitted.
 *
 * Any throw after the auth check (a projection error, an unreadable session
 * row) is logged and returns a no-store 500 `{ code: "FRAME_ERROR" }`. A
 * `sessions.state` that is not valid JSON only omits `pending`.
 */

import { NextResponse } from "next/server";
import { PendingTurnSchema, type PendingTurn } from "@mythxengine/types";
import { projectGameFrame } from "@/server/frames/project";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

type PendingDecision = Pick<PendingTurn, "requestId" | "awaiting" | "beats" | "answer">;

/** The paused turn's decision as GET /frame ships it, or undefined. */
function readPendingDecision(sessionId: string): PendingDecision | undefined {
  const row = getSharedDb().prepare("SELECT state FROM sessions WHERE id = ?").get(sessionId) as
    | { state: string }
    | null
    | undefined;
  if (!row) return undefined;
  let state: { worldState?: { pendingTurn?: unknown } | null };
  try {
    state = JSON.parse(row.state) as { worldState?: { pendingTurn?: unknown } | null };
  } catch (error) {
    console.warn(
      `[frame] session ${sessionId}: sessions.state is not valid JSON; omitting pending`,
      error
    );
    return undefined;
  }
  const stored = state.worldState?.pendingTurn;
  if (stored === undefined || stored === null) return undefined;
  const parsed = PendingTurnSchema.safeParse(stored);
  if (!parsed.success) {
    console.warn(
      `[frame] session ${sessionId}: worldState.pendingTurn fails PendingTurnSchema; omitting pending`,
      parsed.error.issues
    );
    return undefined;
  }
  const { requestId, awaiting, beats, answer } = parsed.data;
  return { requestId, awaiting, beats, ...(answer ? { answer } : {}) };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) {
    auth.response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    return auth.response;
  }

  try {
    const revision = () =>
      getSharedDb().prepare("SELECT revision FROM sessions WHERE id = ?").get(sessionId) as
        | { revision: number }
        | null
        | undefined;

    // Projection reads several views of session state. Return it as reviewable
    // only when the durable revision stayed fixed across the whole projection.
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = revision();
      if (!before) {
        return NextResponse.json(
          { error: "Session not found" },
          { status: 404, headers: NO_STORE }
        );
      }
      const frame = await projectGameFrame(sessionId);
      const pending = readPendingDecision(sessionId);
      const after = revision();
      if (!frame || !after) {
        return NextResponse.json(
          { error: "Session not found" },
          { status: 404, headers: NO_STORE }
        );
      }
      if (Number(before.revision) === Number(after.revision)) {
        return NextResponse.json(
          {
            frame,
            reviewToken: `session-revision:${Number(after.revision)}`,
            ...(pending ? { pending } : {}),
          },
          { headers: NO_STORE }
        );
      }
    }

    return NextResponse.json(
      { error: "Frame changed while it was being read", code: "FRAME_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  } catch (error) {
    console.error(`[frame] session ${sessionId}: frame projection failed`, error);
    return NextResponse.json(
      { error: "Frame unavailable", code: "FRAME_ERROR" },
      { status: 500, headers: NO_STORE }
    );
  }
}
