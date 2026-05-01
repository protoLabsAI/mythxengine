import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, updateWorldGeneration } from "@mythxengine/storage";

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

type RouteParams = { params: Promise<{ worldId: string; entityId: string }> };

/**
 * GET /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 * Fetch a single entity by ID.
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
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
    const entity = entities[entityId];

    if (!entity) {
      return NextResponse.json(
        { error: `Entity '${entityId}' not found in ${type}` },
        { status: 404 }
      );
    }

    return NextResponse.json(entity);
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] GET Error:`, err);
    return NextResponse.json({ error: "Failed to fetch entity" }, { status: 500 });
  }
}

/**
 * Deep merge source into target. Arrays are replaced, not merged.
 */
function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>
): Record<string, unknown> {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    const srcVal = source[key];
    const tgtVal = result[key];
    if (
      srcVal !== null &&
      typeof srcVal === "object" &&
      !Array.isArray(srcVal) &&
      tgtVal !== null &&
      typeof tgtVal === "object" &&
      !Array.isArray(tgtVal)
    ) {
      result[key] = deepMerge(tgtVal as Record<string, unknown>, srcVal as Record<string, unknown>);
    } else {
      result[key] = srcVal;
    }
  }
  return result;
}

/**
 * PATCH /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 * Deep merge partial fields into an existing entity.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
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
    const existing = entities[entityId];

    if (!existing) {
      return NextResponse.json(
        { error: `Entity '${entityId}' not found in ${type}` },
        { status: 404 }
      );
    }

    const updated = deepMerge(existing as Record<string, unknown>, body);
    entities[entityId] = updated;
    compiled[type] = entities;

    updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });

    return NextResponse.json(updated);
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] PATCH Error:`, err);
    return NextResponse.json({ error: "Failed to update entity" }, { status: 500 });
  }
}

/**
 * DELETE /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 * Remove an entity from the record.
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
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

    if (!entities[entityId]) {
      return NextResponse.json(
        { error: `Entity '${entityId}' not found in ${type}` },
        { status: 404 }
      );
    }

    delete entities[entityId];
    compiled[type] = entities;

    updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] DELETE Error:`, err);
    return NextResponse.json({ error: "Failed to delete entity" }, { status: 500 });
  }
}
