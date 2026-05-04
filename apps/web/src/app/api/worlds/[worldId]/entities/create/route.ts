import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, updateWorldGeneration } from "@mythxengine/storage";
import { randomUUID } from "crypto";

import { DB_PATH } from "@/lib/data-paths";
import { isEntityType, invalidTypeError, slugify, validateEntity } from "@/lib/world-entities";
import { requireLicense } from "@/lib/license/server";

/**
 * POST /api/worlds/[worldId]/entities/create?type=archetypes
 *
 * Creates a new entity in the world pack. ID resolution order:
 *   1. `body.id` if provided (must be unique within the type bucket)
 *   2. slugified `body.name` if non-empty and yields ≥1 alphanumeric char
 *      (collisions get `-2`, `-3`, ... suffixes)
 *   3. full UUID fallback
 *
 * Slugs are preferred because pack JSON is human-readable and slug ids
 * make it greppable. The 8-char UUID truncation used previously was
 * collision-prone (~32 bits → birthday risk in the low thousands).
 *
 * The body need not be a fully-valid entity — pack authoring is
 * incremental — so we accept partial bodies and let later PATCH calls
 * complete them. We DO reject obviously broken shapes (non-object body,
 * malformed `id`, etc.).
 */
export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  // License gate — adding entities is paid (edit_world_content).
  const gate = await requireLicense(request, "edit_world_content");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;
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

  if ("id" in body && (typeof body.id !== "string" || body.id.length === 0)) {
    return NextResponse.json(
      { error: "If provided, `id` must be a non-empty string" },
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

    const entityId = resolveEntityId(body, entities);
    if (entityId === null) {
      return NextResponse.json(
        { error: `Entity '${body.id as string}' already exists in ${type}` },
        { status: 409 }
      );
    }

    body.id = entityId;

    // Optional shape validation: if the body looks complete enough to
    // resemble a full entity, validate. This catches type errors at create
    // time (eg. `hp: "lots"`) without forcing every blank-stub create to
    // pass the full schema.
    if (looksComplete(body)) {
      const validation = validateEntity(type, body);
      if (!validation.ok) {
        return NextResponse.json(
          {
            error: `Invalid ${type.replace(/s$/, "")} payload`,
            issues: validation.issues,
          },
          { status: 400 }
        );
      }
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

/**
 * Pick a unique id for the new entity. Returns null if the caller-supplied
 * `body.id` collides with an existing one (the 409 case — we don't
 * silently rename their explicit id).
 */
function resolveEntityId(
  body: Record<string, unknown>,
  existing: Record<string, unknown>
): string | null {
  // `existing` comes from JSON.parse so it has Object.prototype on its
  // chain — we MUST use own-property checks here. With `key in existing`,
  // `body.id = "constructor"` (or "toString", "hasOwnProperty", ...)
  // would always look like a collision and slug suffixing would never
  // terminate on a correct candidate.
  const has = (key: string) => Object.prototype.hasOwnProperty.call(existing, key);

  // Caller-provided id wins, no auto-suffixing — collision is a 409.
  if (typeof body.id === "string" && body.id.length > 0) {
    return has(body.id) ? null : body.id;
  }

  // Try a slug from `name`. Only use it if slugify yields content; pure
  // emoji / whitespace names fall through to the UUID branch.
  if (typeof body.name === "string" && body.name.trim().length > 0) {
    const base = slugify(body.name);
    if (base) {
      let candidate = base;
      let n = 2;
      while (has(candidate)) {
        candidate = `${base}-${n}`;
        n += 1;
      }
      return candidate;
    }
  }

  // Last resort: full UUID.
  return randomUUID();
}

/**
 * Heuristic for whether to run schema validation on create. A "complete"
 * body has a name AND at least one type-specific field beyond id/name.
 * Stub creates from the UI ({id, name: ""}) skip validation so users can
 * fill the rest in via PATCH.
 */
function looksComplete(body: Record<string, unknown>): boolean {
  const name = body.name;
  if (typeof name !== "string" || name.trim().length === 0) return false;
  const meaningfulKeys = Object.keys(body).filter(
    (k) => k !== "id" && k !== "name" && body[k] !== null && body[k] !== undefined && body[k] !== ""
  );
  return meaningfulKeys.length > 0;
}
