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
 */

import { NextResponse } from "next/server";
import { projectGameFrame } from "@/server/frames/project";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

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
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }
    const frame = await projectGameFrame(sessionId);
    const after = revision();
    if (!frame || !after) {
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }
    if (Number(before.revision) === Number(after.revision)) {
      return NextResponse.json(
        { frame, reviewToken: `session-revision:${Number(after.revision)}` },
        { headers: NO_STORE }
      );
    }
  }

  return NextResponse.json(
    { error: "Frame changed while it was being read", code: "FRAME_CHANGED" },
    { status: 409, headers: NO_STORE }
  );
}
