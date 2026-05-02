import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, updateWorldGeneration } from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import { isEntityType, invalidTypeError, validateEntity } from "@/lib/world-entities";

type RouteParams = { params: Promise<{ worldId: string; entityId: string }> };

/**
 * GET /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 * Fetch a single entity by ID. (Image hydration is handled by the list
 * route; single-entity fetches are used by editors that already have
 * media URLs from the list response.)
 */
export async function GET(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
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
 * Deep merge `source` into `target`. Arrays are replaced, not merged —
 * array-element merging has no canonical key to align by, and PATCH
 * semantics in this app match the editor's "send the whole array" UX.
 */
function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...target };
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
 *
 * Deep-merges partial fields into an existing entity. Guarantees:
 * 1. Storage key (URL `entityId`) is the source of truth — `body.id` is
 *    stripped before merge so a client cannot desync the key from the
 *    entity's self-reference.
 * 2. The merged result is validated against the entity schema. Writes
 *    that would produce an invalid entity are rejected with a 400 and
 *    field-level errors (unless the *existing* entity was already
 *    invalid, in which case we tolerate the patch since it's not making
 *    things worse — protects in-flight schema migrations).
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Body must be a JSON object" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  // Storage key wins — `id` is not patchable. Silently strip rather than
  // 400 so clients can round-trip a full entity without special-casing.
  if ("id" in body) delete body.id;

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

    const merged = deepMerge(existing as Record<string, unknown>, body);

    // Re-stamp id from the storage key (covers entities authored before id was tracked).
    merged.id = entityId;

    // Validate the merged result. Tolerate patches over already-invalid
    // entities — the patch isn't introducing the breakage and we don't
    // want to lock users out of fixing legacy data.
    const validation = validateEntity(type, merged);
    if (!validation.ok) {
      const existingValidation = validateEntity(type, existing);
      if (existingValidation.ok) {
        return NextResponse.json(
          {
            error: "Patch would produce an invalid entity",
            issues: validation.issues,
          },
          { status: 400 }
        );
      }
      // Existing was already invalid — allow but log.
      console.warn(
        `[/api/worlds/${worldId}/entities/${entityId}] PATCH applied to entity that fails ${type} schema (legacy tolerance):`,
        validation.issues
      );
    }

    entities[entityId] = merged;
    compiled[type] = entities;

    updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });

    return NextResponse.json(merged);
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] PATCH Error:`, err);
    return NextResponse.json({ error: "Failed to update entity" }, { status: 500 });
  }
}

/**
 * DELETE /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 * Remove an entity from the record. Referential-integrity checking is
 * deferred to a follow-up task (#18) — this is a pure delete.
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  const { worldId, entityId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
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
