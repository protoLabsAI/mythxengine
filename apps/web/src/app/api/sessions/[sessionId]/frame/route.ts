/**
 * GET /api/sessions/:sessionId/frame
 *
 * Returns the GameFrame projection of the session's current persisted
 * state — the HUD half of the frame loop (party, clocks, combat,
 * location + pack scene art, scene type). Narration / dialogue / shop /
 * rest bands and GM-curated actions arrive via the turn flow, not this
 * route; see apps/web/src/server/frames/project.ts.
 */

import { NextResponse } from "next/server";
import { projectGameFrame } from "@/server/frames/project";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const frame = await projectGameFrame(sessionId);
  if (!frame) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  return NextResponse.json({ frame });
}
