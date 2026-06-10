/**
 * POST /api/sessions/:sessionId/frame/turn
 *
 * Runs one GM turn (player intent in, next GameFrame out) — the
 * interactive half of the frame loop. Body: { text: string }.
 * 404 unknown session, 503 when no LLM credential is configured.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { runFrameTurn } from "@/server/frames/executor";

const BodySchema = z.object({
  text: z.string().min(1, "text is required"),
});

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
    const frame = await runFrameTurn(sessionId, parsed.data);
    return NextResponse.json({ frame });
  } catch (err) {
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
