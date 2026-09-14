import { withoutPendingArt } from "@/lib/frame-art";
/**
 * GET /api/sessions/:sessionId/frame/history
 *
 * Returns the session's played frames oldest→newest — the read-only
 * past the frame page tabs back through (`◀ TURN N / M ▶`). Frames are
 * appended by the turn executor into worldState.frameHistory (capped
 * at 100); each entry is re-validated against GameFrameSchema here and
 * invalid entries are skipped (a bad entry is a bug at the writer, not
 * something for the page to tolerate). A frame is never served with its
 * art `pending` (see `withoutPendingArt`). 404 unknown session.
 */

import { NextResponse } from "next/server";
import { GameFrameSchema, type GameFrame } from "@mythxengine/types";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const ctx = createSqliteToolContext();
  const session = await ctx.sessions.get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const worldState = (session.worldState ?? {}) as Record<string, unknown>;
  const stored = Array.isArray(worldState.frameHistory) ? worldState.frameHistory : [];

  const frames: GameFrame[] = [];
  for (const entry of stored) {
    const parsed = GameFrameSchema.safeParse(entry);
    if (parsed.success) {
      frames.push(withoutPendingArt(parsed.data));
    } else {
      console.warn(`[/frame/history] skipping invalid stored frame for ${sessionId}`);
    }
  }

  return NextResponse.json({ frames });
}
