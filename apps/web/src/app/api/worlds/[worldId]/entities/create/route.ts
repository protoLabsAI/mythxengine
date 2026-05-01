import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, updateWorldGeneration } from "@mythxengine/storage";
import { randomUUID } from "crypto";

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
 * POST /api/worlds/[worldId]/entities/create?type=archetypes
 * Create a new entity in the world pack.
 */
export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!type || !isValidEntityType(type)) {
    return NextResponse.json(
      { error: `Invalid or missing type. Must be one of: ${VALID_ENTITY_TYPES.join(", ")}` },
      { status: 400 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Ensure the entity has an id
  if (!body.id || typeof body.id !== "string") {
    body.id = randomUUID().slice(0, 8);
  }

  const entityId = body.id as string;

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

    if (entities[entityId]) {
      return NextResponse.json(
        { error: `Entity '${entityId}' already exists in ${type}` },
        { status: 409 }
      );
    }

    entities[entityId] = body;
    compiled[type] = entities;

    updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });

    return NextResponse.json(body, { status: 201 });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/create] Error:`, err);
    return NextResponse.json({ error: "Failed to create entity" }, { status: 500 });
  }
}
