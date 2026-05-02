import { NextResponse } from "next/server";
import { getSharedDb } from "@/lib/sqlite-tool-context";
import {
  getWorldCompiled,
  getWorldMeta,
  worldExists,
  createWorldStub,
  updateWorldGeneration,
} from "@mythxengine/storage";
import { slugify } from "@/lib/world-entities";

type RouteParams = { params: Promise<{ worldId: string }> };

/**
 * POST /api/worlds/[worldId]/duplicate
 *
 * Forks a world pack — copies the compiled JSON under a new id with a
 * new name. Useful for "save as", branching during development, or
 * making variants without losing the original.
 *
 * Body (all optional): `{ name?: string, tagline?: string }`
 *   - `name`: new pack name. Defaults to `"<original name> (copy)"`.
 *     The id is derived from the slugified name with `-2`, `-3`
 *     collision suffixes — ids are server-controlled, never accepted
 *     from the caller (matches the POST /api/worlds policy).
 *   - `tagline`: optional override. Defaults to the original's tagline.
 *
 * Sessions, media files, and the original pack are unaffected. The
 * compiled JSON's `meta.id` and `meta.name` are rewritten to match the
 * new pack so downstream consumers see a self-consistent record.
 */
export async function POST(request: Request, { params }: RouteParams) {
  const { worldId } = await params;

  // Body is optional — empty body uses defaults. Read the raw text first
  // because content-length isn't reliably set on POSTs without a body
  // (Node's Request constructor doesn't auto-populate it), so the only
  // reliable "is there a body" signal is the body itself.
  let body: { name?: unknown; tagline?: unknown } = {};
  const raw = await request.text();
  if (raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed !== null) {
        if (typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
        }
        body = parsed as typeof body;
      }
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
  }

  try {
    const db = getSharedDb();

    if (!worldExists(db, worldId)) {
      return NextResponse.json({ error: `World '${worldId}' not found` }, { status: 404 });
    }

    const sourceMeta = getWorldMeta(db, worldId);
    const sourceCompiledJson = getWorldCompiled(db, worldId);
    if (!sourceMeta || !sourceCompiledJson) {
      // Pack row exists but has no compiled blob — nothing to duplicate.
      return NextResponse.json(
        { error: `World '${worldId}' has no compiled data to duplicate` },
        { status: 409 }
      );
    }

    let sourceCompiled: Record<string, unknown>;
    try {
      sourceCompiled = JSON.parse(sourceCompiledJson);
    } catch {
      return NextResponse.json(
        { error: `World '${worldId}' has invalid compiled data` },
        { status: 500 }
      );
    }

    const newName =
      typeof body.name === "string" && body.name.trim().length > 0
        ? body.name.trim()
        : `${sourceMeta.name} (copy)`;
    const newTagline = typeof body.tagline === "string" ? body.tagline : (sourceMeta.tagline ?? "");

    const baseId = slugify(newName);
    if (!baseId) {
      return NextResponse.json(
        { error: "`name` must contain at least one alphanumeric character" },
        { status: 400 }
      );
    }
    let newId = baseId;
    let n = 2;
    while (worldExists(db, newId)) {
      newId = `${baseId}-${n}`;
      n += 1;
    }

    // Rewrite meta to point at the new pack so the compiled blob's
    // self-reference matches the storage key. `meta` may be missing on
    // legacy/in-progress packs — only mutate what's there.
    if (
      sourceCompiled.meta &&
      typeof sourceCompiled.meta === "object" &&
      !Array.isArray(sourceCompiled.meta)
    ) {
      const meta = sourceCompiled.meta as Record<string, unknown>;
      meta.id = newId;
      meta.name = newName;
      meta.tagline = newTagline;
    }

    createWorldStub(db, newId, newName, {
      tier: sourceMeta.tier,
      status: "draft",
      tagline: newTagline,
    });
    updateWorldGeneration(db, newId, {
      status: "draft",
      compiled: JSON.stringify(sourceCompiled),
    });

    return NextResponse.json(
      { id: newId, name: newName, tagline: newTagline, sourceId: worldId, status: "draft" },
      { status: 201 }
    );
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/duplicate] POST failed:`, err);
    return NextResponse.json({ error: "Failed to duplicate world" }, { status: 500 });
  }
}
