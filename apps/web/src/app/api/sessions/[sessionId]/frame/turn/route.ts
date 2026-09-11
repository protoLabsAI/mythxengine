/**
 * POST /api/sessions/:sessionId/frame/turn
 *
 * Runs one GM turn (player intent in, next GameFrame out) — the
 * interactive half of the frame loop. Body: { text, expectedTurn }.
 * 404 unknown session, 503 when no LLM credential is configured.
 *
 * Once the turn has committed its frame, the route schedules a
 * frame-memory pass for after the response (server/frames/schedule-memory.ts
 * → memory.ts): windows the new frame sealed become story pages, at most
 * once each.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { runFrameTurn } from "@/server/frames/executor";
import { scheduleFrameMemory } from "@/server/frames/schedule-memory";
import { getSessionManager } from "@/lib/sqlite-tool-context";
import { assertFrameTurn, FrameRequestError, withFrameMutation } from "@/server/frames/admission";

const BodySchema = z
  .object({
    text: z.string().trim().min(1, "text is required"),
    expectedTurn: z.number().int().nonnegative(),
  })
  .strict();

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.format() },
      { status: 400 }
    );
  }

  try {
    const frame = await withFrameMutation(sessionId, async () => {
      assertFrameTurn(await getSessionManager().get(sessionId), parsed.data.expectedTurn);
      return runFrameTurn(sessionId, { text: parsed.data.text });
    });
    scheduleFrameMemory(sessionId);
    return NextResponse.json({ frame });
  } catch (err) {
    if (err instanceof FrameRequestError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("Session not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    if (isCredentialResolutionError(message)) {
      return NextResponse.json({ error: message }, { status: 503 });
    }
    console.error(`[/api/sessions/${sessionId}/frame/turn] turn failed:`, err);
    return NextResponse.json({ error: "Frame turn failed" }, { status: 500 });
  }
}
