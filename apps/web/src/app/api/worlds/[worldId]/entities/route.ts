import { NextResponse } from "next/server";
import { getDb, getWorldCompiled } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";

const VALID_ENTITY_TYPES = [
  "archetypes",
  "locations",
  "npcs",
  "monsters",
  "items",
  "encounters",
  "conditions",
  "factions",
  "situations",
  "arcs",
] as const;

type EntityType = (typeof VALID_ENTITY_TYPES)[number];

function isValidEntityType(type: string): type is EntityType {
  return VALID_ENTITY_TYPES.includes(type as EntityType);
}

/**
 * GET /api/worlds/[worldId]/entities?type=archetypes
 * List all entities of a given type from a world pack's compiled JSON.
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!type || !isValidEntityType(type)) {
    return NextResponse.json(
      { error: `Invalid or missing type. Must be one of: ${VALID_ENTITY_TYPES.join(", ")}` },
      { status: 400 }
    );
  }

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

    const entities = (compiled[type] as Record<string, unknown>) ?? {};
    return NextResponse.json({ entities, count: Object.keys(entities).length });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities] Error:`, err);
    return NextResponse.json({ error: "Failed to fetch entities" }, { status: 500 });
  }
}
