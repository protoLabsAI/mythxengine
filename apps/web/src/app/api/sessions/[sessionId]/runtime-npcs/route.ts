/**
 * GET /api/sessions/[sessionId]/runtime-npcs
 *
 * Returns NPCs registered via the `add_npc` runtime tool — the
 * fabricated-NPC overlay that sits beside the world pack. Used by the
 * dialogue card to look up portraits for NPCs that aren't pack-bundled.
 *
 * Optional `?npcId=...` query narrows to a single NPC; useful for hooks
 * that don't want the full map. Pack NPCs are intentionally excluded —
 * those have their own `/api/worlds/{packId}/entities?type=npcs` route.
 */

import { NextResponse } from "next/server";
import { getDb, getSessionState } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";

interface RuntimeNpc {
  id: string;
  name: string;
  description?: string;
  attitude?: string;
  narrativeRole?: string;
  runtime?: boolean;
  images?: { portrait?: { url?: string } };
}

interface SessionStateShape {
  npcs?: Record<string, RuntimeNpc>;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const url = new URL(request.url);
  const npcIdFilter = url.searchParams.get("npcId");

  try {
    const db = getDb(DB_PATH);
    const stateJson = getSessionState(db, sessionId);

    if (!stateJson) {
      return NextResponse.json({ npcs: {} });
    }

    const state = JSON.parse(stateJson) as SessionStateShape;
    const allNpcs = state.npcs ?? {};

    // Only runtime entries — `runtime: true` is the marker `add_npc`
    // sets. Pack NPCs that may have been mirrored into session state
    // for relationship tracking shouldn't leak through this endpoint.
    const runtime = Object.fromEntries(
      Object.entries(allNpcs).filter(([, npc]) => npc.runtime === true)
    );

    if (npcIdFilter) {
      const single = runtime[npcIdFilter];
      return NextResponse.json({
        npcs: single ? { [npcIdFilter]: single } : {},
      });
    }

    return NextResponse.json({ npcs: runtime });
  } catch (err) {
    console.error(`[/api/sessions/${sessionId}/runtime-npcs] Error:`, err);
    return NextResponse.json({ npcs: {} });
  }
}
