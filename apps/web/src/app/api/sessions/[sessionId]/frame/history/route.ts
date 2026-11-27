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
 *
 * Alongside `frames`, `beats` maps each served frame's turn (as a JSON
 * key) to the beats that turn committed (worldState.turnBeats, #863
 * Phase 1), for per-beat paging. Each turn's beats are validated with
 * FrameTurnBeatsSchema; a turn with none stored, or whose stored beats
 * fail validation, gets its narration frame alone. Beats never serve
 * art `pending` either.
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * 401 otherwise, checked before the session lookup so an unauthenticated
 * caller cannot probe which session ids exist.
 */

import { NextResponse } from "next/server";
import { FrameTurnBeatsSchema, GameFrameSchema, type GameFrame } from "@mythxengine/types";
import { createSqliteToolContext } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) return auth.response;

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

  const storedBeats =
    worldState.turnBeats &&
    typeof worldState.turnBeats === "object" &&
    !Array.isArray(worldState.turnBeats)
      ? (worldState.turnBeats as Record<string, unknown>)
      : {};
  const beats: Record<string, GameFrame[]> = {};
  for (const frame of frames) {
    const key = String(frame.turn);
    if (!Object.hasOwn(storedBeats, key)) {
      beats[key] = [frame];
      continue;
    }
    const parsed = FrameTurnBeatsSchema.safeParse({ turn: frame.turn, beats: storedBeats[key] });
    if (parsed.success) {
      beats[key] = parsed.data.beats.map(withoutPendingArt);
    } else {
      console.warn(
        `[/frame/history] serving frame alone for invalid stored beats of turn ${key} for ${sessionId}`
      );
      beats[key] = [frame];
    }
  }

  return NextResponse.json({ frames, beats });
}
