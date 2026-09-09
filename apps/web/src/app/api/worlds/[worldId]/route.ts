import { NextResponse } from "next/server";
import { getSharedDb, getWorldPackManager, getSessionManager } from "@/lib/sqlite-tool-context";
import { listSessionsMeta } from "@mythxengine/storage";

type RouteParams = { params: Promise<{ worldId: string }> };

const DELETE_PREVIEW_SESSIONS = 25;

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
 * The full sequence — existence check, session count, refusal-vs-cascade
 * branch, session DELETE, pack DELETE — runs inside a single sqlite
 * transaction. This closes the TOCTOU window where a session could be
 * created between the pre-flight check and the deletes, leaving an
 * orphan after the pack vanished. The sqlite driver's `db.transaction()`
 * is synchronous, so the whole branch executes atomically against
 * concurrent writers.
 *
 * The cascade DELETE returns its own affected-rows count, which is
 * reported as `sessionsDeleted` — accurate even when there are >1000
 * sessions (the prior implementation capped a preview list at 1000 and
 * reported `.length`).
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

    // Atomic decision + execution. The transaction returns one of three
    // outcomes that the route handler maps to a response. Doing it this
    // way (data-out, response-shape decision in the synchronous handler)
    // keeps the transaction body free of NextResponse construction.
    type Outcome =
      | { kind: "not_found" }
      | { kind: "blocked"; sessionCount: number; preview: { id: string; name: string }[] }
      | { kind: "deleted"; sessionsDeleted: number; deletedSessionIds: string[] };

    const decide = db.transaction((): Outcome => {
      const exists = db.prepare("SELECT 1 FROM world_packs WHERE id = ?").get(worldId);
      if (!exists) return { kind: "not_found" };

      const countRow = db
        .prepare("SELECT COUNT(*) as count FROM sessions WHERE world_pack_id = ?")
        .get(worldId) as { count: number };
      const sessionCount = countRow.count;

      if (sessionCount > 0 && !cascade) {
        // Build the preview list inside the transaction so it reflects
        // exactly the rows that exist at decision time.
        const preview = listSessionsMeta(db, {
          worldPackId: worldId,
          limit: DELETE_PREVIEW_SESSIONS,
        }).map((s) => ({ id: s.id, name: s.name }));
        return { kind: "blocked", sessionCount, preview };
      }

      let sessionsDeleted = 0;
      let deletedSessionIds: string[] = [];
      if (cascade && sessionCount > 0) {
        // Collect the ids before deleting them: cached session managers
        // elsewhere in this process are holding snapshots of these rows
        // and have to be told, or they will keep serving deleted games.
        deletedSessionIds = (
          db.prepare("SELECT id FROM sessions WHERE world_pack_id = ?").all(worldId) as Array<{
            id: string;
          }>
        ).map((r) => r.id);
        const result = db.prepare("DELETE FROM sessions WHERE world_pack_id = ?").run(worldId);
        sessionsDeleted = Number(result.changes);
      }
      db.prepare("DELETE FROM world_packs WHERE id = ?").run(worldId);
      return { kind: "deleted", sessionsDeleted, deletedSessionIds };
    });

    const outcome = decide();

    if (outcome.kind === "not_found") {
      return NextResponse.json({ error: `World '${worldId}' not found` }, { status: 404 });
    }
    if (outcome.kind === "blocked") {
      return NextResponse.json(
        {
          error: `Cannot delete world '${worldId}': ${outcome.sessionCount} session${outcome.sessionCount === 1 ? "" : "s"} reference it`,
          sessionCount: outcome.sessionCount,
          sessions: outcome.preview,
          hint: "Re-issue with ?cascade=true to delete the pack and its sessions.",
        },
        { status: 409 }
      );
    }

    // Clear the managers' in-memory caches. Done outside the transaction
    // because cache ops aren't transactional and a throw here shouldn't
    // roll back the persisted delete.
    try {
      await packManager.delete(worldId);
    } catch {
      // Manager.delete is idempotent — the row is already gone.
    }
    const sessionManager = getSessionManager();
    for (const id of outcome.deletedSessionIds) sessionManager.invalidate(id);

    return NextResponse.json({
      ok: true,
      cascaded: cascade && outcome.sessionsDeleted > 0,
      sessionsDeleted: outcome.sessionsDeleted,
    });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}] DELETE failed:`, err);
    return NextResponse.json({ error: "Failed to delete world" }, { status: 500 });
  }
}
