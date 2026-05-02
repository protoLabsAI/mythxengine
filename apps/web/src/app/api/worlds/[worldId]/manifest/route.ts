import { NextResponse } from "next/server";
import { getDb, getWorldCompiled } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { ENTITY_TYPES, type EntityType } from "@/lib/world-entities";

/**
 * GET /api/worlds/[worldId]/manifest
 *
 * Returns a flat `{ entityType: [id, ...] }` map for every entity in
 * the compiled pack — the lightweight index the world-browser uses to
 * resolve cross-entity references into clickable links without
 * round-tripping the full entity records (the /entities route returns
 * each bucket's full content + image hydration).
 *
 * Tens of bytes per id × ~100 entities per pack = a sub-KB payload that
 * the UI fetches once on world open and caches for the session.
 *
 * Response shape: `{ manifest: { archetypes: string[], locations: string[], ... } }`.
 * Buckets that don't exist in the pack are returned as empty arrays so
 * the UI doesn't have to defend against missing keys.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;

  try {
    const db = getDb(DB_PATH);
    const compiledJson = getWorldCompiled(db, worldId);
    if (!compiledJson) {
      return NextResponse.json({ error: "World not found" }, { status: 404 });
    }

    let compiled: Record<string, unknown>;
    try {
      compiled = JSON.parse(compiledJson);
    } catch {
      return NextResponse.json({ error: "World has invalid compiled data" }, { status: 500 });
    }

    const manifest: Record<EntityType, string[]> = {} as Record<EntityType, string[]>;
    for (const type of ENTITY_TYPES) {
      const bucket = compiled[type];
      if (bucket && typeof bucket === "object" && !Array.isArray(bucket)) {
        manifest[type] = Object.keys(bucket as Record<string, unknown>);
      } else {
        manifest[type] = [];
      }
    }

    return NextResponse.json({ manifest });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/manifest] GET failed:`, err);
    return NextResponse.json({ error: "Failed to load manifest" }, { status: 500 });
  }
}
