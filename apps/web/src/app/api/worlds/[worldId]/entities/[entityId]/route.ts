import { NextResponse } from "next/server";
import {
  getDb,
  getWorldCompiled,
  getWorldVersionInfo,
  updateWorldGeneration,
  updateWorldGenerationIfVersion,
} from "@mythxengine/storage";

import { DB_PATH } from "@/lib/data-paths";
import {
  isEntityType,
  invalidTypeError,
  validateEntity,
  findReferencesTo,
} from "@/lib/world-entities";
import { requireLicense } from "@/lib/license/server";

type RouteParams = { params: Promise<{ worldId: string; entityId: string }> };

/**
 * GET /api/worlds/[worldId]/entities/[entityId]?type=archetypes
 *
 * Fetch a single entity by ID. Response includes an `ETag` header
 * carrying the world pack's `compiled_version`; clients capture it and
 * send it back as `If-Match` on PATCH/DELETE so concurrent writes
 * (eg. from the generation pipeline) are detected and rejected with
 * 412 Precondition Failed instead of silently overwriting edits.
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

    const versionInfo = getWorldVersionInfo(db, worldId);
    const headers: Record<string, string> = {};
    if (versionInfo) {
      headers.ETag = `"${versionInfo.version}"`;
    }
    return NextResponse.json(entity, { headers });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] GET Error:`, err);
    return NextResponse.json({ error: "Failed to fetch entity" }, { status: 500 });
  }
}

/**
 * Parse a strong ETag from an `If-Match` header into a numeric version.
 * Accepts both `"42"` (RFC 7232 strong) and bare `42` (lenient — clients
 * that don't quote). Returns null if absent or unparseable.
 */
function parseIfMatchVersion(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim().replace(/^W\//, "").replace(/^"|"$/g, "");
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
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
 *    field-level errors. (Greenfield — no legacy tolerance.)
 * 3. Optimistic concurrency: if `If-Match` is supplied, the version is
 *    checked against the pack's `compiled_version` at write time. A
 *    mismatch returns 412 Precondition Failed with the current version,
 *    so a UI can re-fetch and offer a merge instead of silently
 *    overwriting concurrent edits (eg. from the generation pipeline).
 *    Without `If-Match`, writes proceed unconditionally — keeps
 *    backwards compatibility with clients not yet sending the header.
 * 4. Status gate: when the world's status is "generating", PATCH
 *    returns 409 immediately — generation will overwrite the compiled
 *    blob at the end and the user's edit would be lost.
 */
export async function PATCH(request: Request, { params }: RouteParams) {
  // License gate — entity edits are paid (edit_world_content).
  const gate = await requireLicense(request, "edit_world_content");
  if (!("payload" in gate)) return gate;

  const { worldId, entityId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
  }

  const ifMatch = parseIfMatchVersion(request.headers.get("If-Match"));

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

    // Status + version probe — single-row read. Cheap.
    const versionInfo = getWorldVersionInfo(db, worldId);
    if (!versionInfo) {
      return NextResponse.json({ error: "World not found" }, { status: 404 });
    }
    if (versionInfo.status === "generating") {
      return NextResponse.json(
        {
          error: "World is currently being generated — edits would be overwritten",
          status: versionInfo.status,
        },
        { status: 409 }
      );
    }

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

    // Validate the merged result. Greenfield project — no legacy
    // tolerance. If the merge produces an invalid entity, we reject.
    // (See CLAUDE.md "Greenfield project" principle.) An invalid stored
    // entity is a bug at its source — fix the generation pipeline, don't
    // make the API tolerate breakage.
    const validation = validateEntity(type, merged);
    if (!validation.ok) {
      return NextResponse.json(
        {
          error: "Patch would produce an invalid entity",
          issues: validation.issues,
        },
        { status: 400 }
      );
    }

    entities[entityId] = merged;
    compiled[type] = entities;

    // If the client supplied If-Match, do a conditional update; on
    // mismatch return 412 with the current version so they can refetch
    // and retry. Without If-Match, fall back to unconditional update
    // (with version still incrementing) — keeps the route compatible
    // with clients that don't yet capture ETags.
    if (ifMatch !== null) {
      const ok = updateWorldGenerationIfVersion(db, worldId, ifMatch, {
        compiled: JSON.stringify(compiled),
      });
      if (!ok) {
        const fresh = getWorldVersionInfo(db, worldId);
        return NextResponse.json(
          {
            error: "Version mismatch — pack changed since you read it",
            expected: ifMatch,
            current: fresh?.version ?? null,
            hint: "Re-fetch the entity, re-apply your changes, and retry with the new ETag.",
          },
          {
            status: 412,
            headers: fresh ? { ETag: `"${fresh.version}"` } : {},
          }
        );
      }
    } else {
      updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });
    }

    const fresh = getWorldVersionInfo(db, worldId);
    return NextResponse.json(merged, {
      headers: fresh ? { ETag: `"${fresh.version}"` } : {},
    });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] PATCH Error:`, err);
    return NextResponse.json({ error: "Failed to update entity" }, { status: 500 });
  }
}

/**
 * DELETE /api/worlds/[worldId]/entities/[entityId]?type=archetypes[&force=true]
 *
 * Refuses to drop an entity that other entities reference, returning 409
 * with the inbound reference list so the client can decide what to do
 * (rename, repoint, retry with `force=true`). This is the only protection
 * the world pack has against dangling refs — there are no foreign keys.
 *
 * `?force=true` skips the scan and deletes anyway. Use case: bulk cleanup
 * where the caller has already triaged the orphans, or pruning entities
 * the user knows nobody points at (single-entity packs, fresh worlds).
 *
 * The scan is a string-equality walk — see findReferencesTo() docstring
 * for the rationale and false-positive analysis. Sub-millisecond on any
 * pack we expect to ship.
 */
export async function DELETE(request: Request, { params }: RouteParams) {
  // License gate — entity deletes are paid (edit_world_content).
  const gate = await requireLicense(request, "edit_world_content");
  if (!("payload" in gate)) return gate;

  const { worldId, entityId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const force = searchParams.get("force") === "true";

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
  }

  const ifMatch = parseIfMatchVersion(request.headers.get("If-Match"));

  try {
    const db = getDb(DB_PATH);

    // Status + version probe — same gate as PATCH so deletes during
    // generation can't be silently overwritten when the workflow stamps
    // its final compiled blob.
    const versionInfo = getWorldVersionInfo(db, worldId);
    if (!versionInfo) {
      return NextResponse.json({ error: "World not found" }, { status: 404 });
    }
    if (versionInfo.status === "generating") {
      return NextResponse.json(
        {
          error: "World is currently being generated — deletes would be overwritten",
          status: versionInfo.status,
        },
        { status: 409 }
      );
    }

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

    if (!force) {
      const refs = findReferencesTo(compiled, entityId);
      if (refs.length > 0) {
        return NextResponse.json(
          {
            error: `Cannot delete '${entityId}': ${refs.length} entit${refs.length === 1 ? "y" : "ies"} reference it`,
            refs,
            hint: "Re-issue the request with ?force=true to delete anyway (will leave dangling references).",
          },
          { status: 409 }
        );
      }
    }

    delete entities[entityId];
    compiled[type] = entities;

    if (ifMatch !== null) {
      const ok = updateWorldGenerationIfVersion(db, worldId, ifMatch, {
        compiled: JSON.stringify(compiled),
      });
      if (!ok) {
        const fresh = getWorldVersionInfo(db, worldId);
        return NextResponse.json(
          {
            error: "Version mismatch — pack changed since you read it",
            expected: ifMatch,
            current: fresh?.version ?? null,
          },
          {
            status: 412,
            headers: fresh ? { ETag: `"${fresh.version}"` } : {},
          }
        );
      }
    } else {
      updateWorldGeneration(db, worldId, { compiled: JSON.stringify(compiled) });
    }

    const fresh = getWorldVersionInfo(db, worldId);
    return NextResponse.json(
      { ok: true, forced: force },
      { headers: fresh ? { ETag: `"${fresh.version}"` } : {} }
    );
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities/${entityId}] DELETE Error:`, err);
    return NextResponse.json({ error: "Failed to delete entity" }, { status: 500 });
  }
}
