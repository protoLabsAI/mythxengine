import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { getWorldMediaManager } from "@/lib/sqlite-tool-context";
import { isEntityType, invalidTypeError } from "@/lib/world-entities";
import { requireLicense } from "@/lib/license/server";
import {
  generateEntityImage,
  isImageGeneratableType,
  EntityImageGenError,
  SUPPORTED_ENTITY_IMAGE_TYPES,
} from "@/lib/entity-image-gen";

// Single Zod schema for the public query boundary so error shapes stay
// consistent with the rest of the routes (validateEntity etc.) and we
// don't drift between hand-rolled string checks. Type validation is
// split out so we can return a richer payload (`supported: [...]`) for
// the unsupported-type case below.
const QuerySchema = z.object({
  entityId: z.string().min(1, "`entityId` query param is required"),
  // `?pending=true` opts the result into the staged-preview path:
  // the new image is saved as a pending entry and the canonical
  // image keeps showing in normal listings until the client calls
  // the promote endpoint. Anything other than the literal string
  // "true" is treated as false (default).
  pending: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v === "true"),
});

/**
 * POST /api/worlds/[worldId]/entity-image?type=npcs&entityId=captain-ravens
 *
 * Generate (or regenerate) an image for any image-bearing world-pack
 * entity. Replaces same-role images on the entity (so re-running for
 * an NPC's portrait swaps in the new portrait without touching its
 * token); other-role images survive.
 *
 * Image-bearing types: archetypes, npcs, monsters, locations, items,
 * factions. Other types (encounters, conditions, situations, arcs)
 * return 400 — they have no canonical art role.
 *
 * Returns measured dimensions and generation provenance with the media URL.
 */
export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  // License gate — image generation is a paid feature.
  const gate = await requireLicense(request, "image_generation");
  if (!("payload" in gate)) return gate;

  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const rawType = searchParams.get("type");

  // Type is checked first so the unsupported-type response can carry the
  // SUPPORTED_ENTITY_IMAGE_TYPES list — Zod's flat error wouldn't.
  if (!isEntityType(rawType)) {
    return NextResponse.json(invalidTypeError(rawType), { status: 400 });
  }
  const type = rawType;
  if (!isImageGeneratableType(type)) {
    return NextResponse.json(
      {
        error: `Image generation is not supported for entity type '${type}'`,
        // Derived from ENTITY_IMAGE_CONFIG so this list is always in
        // sync with the helper's actual support matrix.
        supported: SUPPORTED_ENTITY_IMAGE_TYPES,
      },
      { status: 400 }
    );
  }

  const queryParsed = QuerySchema.safeParse({
    entityId: searchParams.get("entityId"),
    pending: searchParams.get("pending"),
  });
  if (!queryParsed.success) {
    return NextResponse.json(
      { error: queryParsed.error.issues[0]?.message ?? "Invalid query" },
      { status: 400 }
    );
  }

  try {
    const result = await generateEntityImage({
      worldId,
      entityType: type,
      entityId: queryParsed.data.entityId,
      db: getDb(DB_PATH),
      worldMedia: getWorldMediaManager(),
      pending: queryParsed.data.pending,
    });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof EntityImageGenError) {
      // Expected failure mode — surface the helper's curated message and
      // mapped HTTP status. Safe to expose because each EntityImageGenError
      // message is hand-written, not derived from raw upstream errors.
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    // Unexpected error — log full details for ops, return a generic
    // message so we don't leak stack traces or internal paths to clients.
    console.error(`[entity-image] Failed for ${type}/${queryParsed.data.entityId}:`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
