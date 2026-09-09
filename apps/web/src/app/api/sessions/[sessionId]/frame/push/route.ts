/**
 * POST /api/sessions/:sessionId/frame/push
 *
 * The push interrupt — spends 2 stress for +1d6 on the current frame's
 * resolution and returns the upgraded GameFrame. Deterministic (no
 * LLM): runs the push_roll shared tool against the persisted roll.
 * Body: { frameId: string }, identifying the displayed frame.
 * 404 unknown session; 409 when the resolution can't be pushed
 * (no resolution, already pushed, no margin/actor).
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { FramePushError, runFramePush } from "@/server/frames/push";
import { FrameRequestError, withFrameMutation } from "@/server/frames/admission";

const BodySchema = z.object({ frameId: z.string().min(1) }).strict();

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    const frame = await withFrameMutation(sessionId, () =>
      runFramePush(sessionId, parsed.data.frameId)
    );
    return NextResponse.json({ frame });
  } catch (err) {
    if (err instanceof FrameRequestError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    if (err instanceof FramePushError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[/api/sessions/${sessionId}/frame/push] push failed:`, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
