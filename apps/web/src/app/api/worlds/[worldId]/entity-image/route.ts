import { NextResponse } from "next/server";
import { getDb } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { getWorldMediaManager } from "@/lib/sqlite-tool-context";
import { isEntityType, invalidTypeError } from "@/lib/world-entities";
import {
  generateEntityImage,
  isImageGeneratableType,
  EntityImageGenError,
  SUPPORTED_ENTITY_IMAGE_TYPES,
} from "@/lib/entity-image-gen";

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
 * Returns `{ imageUrl, seed, prompt, role }` on success.
 *
 * Note: the legacy `/archetypes/[id]/image` endpoint is preserved as a
 * thin wrapper around this helper for the character-creation flow.
 */
export async function POST(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const entityId = searchParams.get("entityId");

  if (!isEntityType(type)) {
    return NextResponse.json(invalidTypeError(type), { status: 400 });
  }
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
  if (!entityId || typeof entityId !== "string") {
    return NextResponse.json({ error: "`entityId` query param is required" }, { status: 400 });
  }

  try {
    const result = await generateEntityImage({
      worldId,
      entityType: type,
      entityId,
      db: getDb(DB_PATH),
      worldMedia: getWorldMediaManager(),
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
    console.error(`[entity-image] Failed for ${type}/${entityId}:`, err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
