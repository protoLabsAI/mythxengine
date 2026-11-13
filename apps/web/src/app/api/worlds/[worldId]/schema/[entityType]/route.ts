import { NextResponse } from "next/server";
import { zodToJsonSchema, type JsonSchema } from "@mythxengine/tools";
import {
  isEntityType,
  invalidTypeError,
  ENTITY_SCHEMAS,
  ENTITY_TYPES,
  type EntityType,
} from "@/lib/world-entities";

// Precompute every JSON Schema once at module load so we don't re-walk
// the Zod tree on every request. Schemas are static (compiled-in), so
// the work is wasted past the first call. Build at module init.
//
// Conversion goes through @mythxengine/tools' `zodToJsonSchema` adapter —
// the single Zod→JSON-Schema path shared with the MCP tool surface. It
// inlines every definition (`$refStrategy: "none"`), so the output is a
// plain object schema carrying its `properties`/`required` at the top
// level, rather than the `{ $ref, definitions }` wrapper a named,
// $ref-keeping conversion would emit.
const PRECOMPUTED_JSON_SCHEMAS: Record<EntityType, JsonSchema> = Object.fromEntries(
  ENTITY_TYPES.map((t) => [t, zodToJsonSchema(ENTITY_SCHEMAS[t])])
) as Record<EntityType, JsonSchema>;

/**
 * GET /api/worlds/[worldId]/schema/[entityType]
 *
 * Expose the canonical Zod schema for an entity type as JSON Schema so the
 * UI (EntityEditor's add-field flow, validation hints, type-aware widgets)
 * can introspect the same shape the PATCH/POST routes validate against.
 *
 * `worldId` is part of the path for routing symmetry with the rest of the
 * `/api/worlds/[worldId]/...` surface but is not used to scope the response —
 * world packs all share the same schema per entity type. We deliberately
 * don't validate that the worldId exists; this endpoint is a static type
 * reflection, not a per-world resource read.
 *
 * The output is a JSON Schema object (inlined, top-level
 * `properties`/`required`) and is heavily cacheable since the schema is
 * compiled in. ETag-equivalent caching via Cache-Control is enough — the
 * schema only changes on a deploy.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ worldId: string; entityType: string }> }
) {
  const { entityType } = await params;

  if (!isEntityType(entityType)) {
    return NextResponse.json(invalidTypeError(entityType), { status: 400 });
  }

  return NextResponse.json(
    {
      entityType,
      schema: PRECOMPUTED_JSON_SCHEMAS[entityType],
    },
    {
      headers: {
        // Schema is compiled-in — safe to cache aggressively. The
        // useEntitySchema hook fetches this with a `?v=` version param
        // (SCHEMA_RESPONSE_VERSION); clients bust a stale cache entry by
        // bumping that constant when the response shape changes, which is
        // what keeps `immutable` safe. CDNs honor immutable to skip
        // revalidation roundtrips entirely.
        "Cache-Control": "public, max-age=3600, immutable",
      },
    }
  );
}
