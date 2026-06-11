/**
 * POST /api/sessions/:sessionId/frame/push
 *
 * The push interrupt — spends 2 stress for +1d6 on the current frame's
 * resolution and returns the upgraded GameFrame. Deterministic (no
 * LLM): runs the push_roll shared tool against the persisted roll.
 * 404 unknown session; 409 when the resolution can't be pushed
 * (no resolution, already pushed, no margin/actor).
 */

import { NextResponse } from "next/server";
import { FramePushError, runFramePush } from "@/server/frames/push";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  try {
    const frame = await runFramePush(sessionId);
    return NextResponse.json({ frame });
  } catch (err) {
    if (err instanceof FramePushError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[/api/sessions/${sessionId}/frame/push] push failed:`, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
