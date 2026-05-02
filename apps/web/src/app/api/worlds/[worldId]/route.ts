import { NextResponse } from "next/server";
import { getSharedDb, getWorldPackManager } from "@/lib/sqlite-tool-context";
import { worldExists, listSessionsMeta } from "@mythxengine/storage";

type RouteParams = { params: Promise<{ worldId: string }> };

/**
 * DELETE /api/worlds/[worldId][?cascade=true]
 *
 * Removes a world pack. By default refuses if any sessions reference the
 * pack — those sessions would otherwise become unloadable, and silently
 * orphaning gameplay state is worse than failing loudly.
 *
 * `?cascade=true` deletes the pack AND all sessions pointing at it. Used
 * when the caller has already triaged or backed up the sessions, or when
 * they're throwing away an experimental world.
 *
 * Note: media files on disk (under data/worlds/[id]/media/) are NOT
 * cleaned up here — they live outside the SQLite store. A separate
 * filesystem-cleanup task can sweep orphaned media; for now they're
 * harmless dead bytes.
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const cascade = searchParams.get("cascade") === "true";

  try {
    const db = getSharedDb();

    if (!worldExists(db, worldId)) {
      return NextResponse.json({ error: `World '${worldId}' not found` }, { status: 404 });
    }

    const sessions = listSessionsMeta(db, { worldPackId: worldId, limit: 1000 });

    if (sessions.length > 0 && !cascade) {
      return NextResponse.json(
        {
          error: `Cannot delete world '${worldId}': ${sessions.length} session${sessions.length === 1 ? "" : "s"} reference it`,
          sessions: sessions.map((s) => ({ id: s.id, name: s.name })),
          hint: "Re-issue with ?cascade=true to delete the pack and its sessions.",
        },
        { status: 409 }
      );
    }

    if (cascade && sessions.length > 0) {
      // Plain SQL delete — the SqliteSessionManager.delete also clears
      // its in-memory cache, but we'd be calling it 1-N times when one
      // statement covers the lot. The cache will resync on next read.
      const stmt = db.prepare("DELETE FROM sessions WHERE world_pack_id = ?");
      stmt.run(worldId);
    }

    await getWorldPackManager().delete(worldId);

    return NextResponse.json({
      ok: true,
      cascaded: cascade && sessions.length > 0,
      sessionsDeleted: cascade ? sessions.length : 0,
    });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}] DELETE failed:`, err);
    return NextResponse.json({ error: "Failed to delete world" }, { status: 500 });
  }
}
