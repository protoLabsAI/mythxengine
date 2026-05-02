import { NextResponse } from "next/server";
import { zodToJsonSchema } from "zod-to-json-schema";
import { isEntityType, invalidTypeError, ENTITY_SCHEMAS } from "@/lib/world-entities";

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
 * The output is `application/schema+json` (JSON Schema draft-07 by default
 * from zod-to-json-schema) and is heavily cacheable since the schema is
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

  const schema = ENTITY_SCHEMAS[entityType];
  const jsonSchema = zodToJsonSchema(schema, {
    name: entityType,
    target: "jsonSchema7",
  });

  return NextResponse.json(
    {
      entityType,
      schema: jsonSchema,
    },
    {
      headers: {
        // Schema is compiled-in — safe to cache aggressively. Clients can
        // re-fetch on app version bump; CDNs honor immutable to skip
        // revalidation roundtrips entirely.
        "Cache-Control": "public, max-age=3600, immutable",
      },
    }
  );
}
