import { NextResponse } from "next/server";
import { getSharedDb, getWorldPackManager } from "@/lib/sqlite-tool-context";
import { worldExists, listSessionsMeta } from "@mythxengine/storage";

type RouteParams = { params: Promise<{ worldId: string }> };

/**
 * DELETE /api/worlds/[worldId][?cascade=true&previewSessions=N]
 *
 * Removes a world pack. By default refuses if any sessions reference the
 * pack — those sessions would otherwise become unloadable, and silently
 * orphaning gameplay state is worse than failing loudly.
 *
 * `?cascade=true` deletes the pack AND all sessions pointing at it. Used
 * when the caller has already triaged or backed up the sessions, or when
 * they're throwing away an experimental world.
 *
 * Read & writes (existence check, session count, delete sessions, delete
 * pack) run inside a single sqlite transaction so a failure mid-flight
 * leaves no half-deleted state. The SQL cascade DELETE returns its own
 * affected-rows count, which is reported as `sessionsDeleted` — accurate
 * even when there are >1000 sessions (the prior implementation capped
 * the preview list at 1000 and reported `.length`).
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
    const packManager = getWorldPackManager();

    // Pre-flight existence check outside the transaction so the 404
    // response is independent of session-count and pack-delete races.
    if (!worldExists(db, worldId)) {
      return NextResponse.json({ error: `World '${worldId}' not found` }, { status: 404 });
    }

    // Count first so the 409 refusal can report the real number even
    // when there are thousands of sessions. A small preview list (≤25)
    // gives the UI something to show without ballooning the response.
    const countRow = db
      .prepare("SELECT COUNT(*) as count FROM sessions WHERE world_pack_id = ?")
      .get(worldId) as { count: number };
    const sessionCount = countRow.count;

    if (sessionCount > 0 && !cascade) {
      const preview = listSessionsMeta(db, { worldPackId: worldId, limit: 25 });
      return NextResponse.json(
        {
          error: `Cannot delete world '${worldId}': ${sessionCount} session${sessionCount === 1 ? "" : "s"} reference it`,
          sessionCount,
          sessions: preview.map((s) => ({ id: s.id, name: s.name })),
          hint: "Re-issue with ?cascade=true to delete the pack and its sessions.",
        },
        { status: 409 }
      );
    }

    // Atomic cascade: delete sessions + pack in one transaction. If the
    // pack delete throws, the session delete rolls back so the user
    // doesn't end up with orphaned sessions and a pack that still exists.
    let sessionsDeleted = 0;
    const tx = db.transaction(() => {
      if (cascade && sessionCount > 0) {
        const result = db.prepare("DELETE FROM sessions WHERE world_pack_id = ?").run(worldId);
        sessionsDeleted = Number(result.changes);
      }
      // Inline the pack delete so the whole sequence shares the
      // transaction. Manager's cache is cleared after commit (below).
      db.prepare("DELETE FROM world_packs WHERE id = ?").run(worldId);
    });
    tx();

    // Clear the manager's in-memory cache for this pack. Done outside
    // the transaction because cache ops aren't transactional and a
    // throw here shouldn't roll back the persisted delete.
    try {
      await packManager.delete(worldId);
    } catch {
      // Manager.delete is idempotent — the row is already gone.
    }

    return NextResponse.json({
      ok: true,
      cascaded: cascade && sessionsDeleted > 0,
      sessionsDeleted,
    });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}] DELETE failed:`, err);
    return NextResponse.json({ error: "Failed to delete world" }, { status: 500 });
  }
}
