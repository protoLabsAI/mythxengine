import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, WorldMediaManager } from "@mythxengine/storage";

import { DB_PATH, DATA_DIR } from "@/lib/data-paths";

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
 * Map plural entity-type query param to the singular form WorldMediaManager
 * stores in its manifest (e.g. "locations" → "location"). Entity types that
 * never have images (encounters, conditions, situations, arcs) still fall
 * through harmlessly — the lookup just returns no matches.
 */
function singular(type: EntityType): string {
  // Every plural in our list is just <singular>s — no irregular cases.
  return type.endsWith("s") ? type.slice(0, -1) : type;
}

const worldMedia = new WorldMediaManager(DATA_DIR);

/**
 * GET /api/worlds/[worldId]/entities?type=archetypes
 * List all entities of a given type from a world pack's compiled JSON,
 * with image URLs hydrated from the world's media manifest. Each matching
 * media entry attaches as `entity.images[role] = { url, alt }`, matching
 * the EntityImagesSchema shape the world-browser pages read.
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

    const entities = (compiled[type] as Record<string, Record<string, unknown>>) ?? {};

    // Hydrate images from worldMedia for this entity type. Best-effort —
    // a media-lookup failure leaves entities without images rather than
    // failing the whole request.
    try {
      const entityType = singular(type);
      const allMedia = await worldMedia.list(worldId);
      const matchingMedia = allMedia.filter((m) => m.entityType === entityType);

      for (const [entityId, entity] of Object.entries(entities)) {
        const matches = matchingMedia.filter((m) => m.entityId === entityId);
        if (matches.length === 0) continue;

        // Build the EntityImagesSchema-shaped images object: { [role]: { url, alt } }.
        // Pack JSON is user-authored and may contain malformed entries — filter
        // existing entries to only those that already match the schema shape so a
        // broken pack can't poison downstream consumers (which dereference
        // entity.images[role].url unconditionally).
        const existingImages = (entity.images as Record<string, unknown> | undefined) ?? {};
        const images: Record<string, { url: string; alt: string }> = {};
        for (const [role, value] of Object.entries(existingImages)) {
          if (
            value &&
            typeof value === "object" &&
            typeof (value as { url?: unknown }).url === "string" &&
            typeof (value as { alt?: unknown }).alt === "string"
          ) {
            images[role] = value as { url: string; alt: string };
          }
        }

        for (const media of matches) {
          if (!media.role) continue;
          // Don't overwrite a URL the pack JSON already set explicitly.
          if (!images[media.role]) {
            images[media.role] = {
              url: `/api/media/world/${worldId}/${media.filename}`,
              alt: typeof entity.name === "string" ? entity.name : entityId,
            };
          }
        }

        entity.images = images;
      }
    } catch (err) {
      console.warn(
        `[/api/worlds/${worldId}/entities] image hydration failed (continuing without images):`,
        err instanceof Error ? err.message : err
      );
    }

    return NextResponse.json({ entities, count: Object.keys(entities).length });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/entities] Error:`, err);
    return NextResponse.json({ error: "Failed to fetch entities" }, { status: 500 });
  }
}
