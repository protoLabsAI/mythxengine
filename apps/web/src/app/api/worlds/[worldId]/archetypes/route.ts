import { resolveWorldImage } from "@mythxengine/worlds";
import { NextResponse } from "next/server";
import { getDb, getWorldCompiled, WorldMediaManager } from "@mythxengine/storage";
import type { Abilities, WorldRulesConfig } from "@mythxengine/types";

import { DB_PATH, DATA_DIR } from "@/lib/data-paths";
import {
  ArchetypeAbilitiesSchema,
  buildCharacterAbilities,
} from "@/server/sessions/archetype-abilities";

const worldMedia = new WorldMediaManager(DATA_DIR);

/**
 * Archetype type for API response
 */
interface ArchetypeResponse {
  id: string;
  name: string;
  tagline: string;
  description: string;
  playstyle: string;
  imageUrl?: string;
  starting: {
    /** One entry per ability the world defines, in the world's order (#1245). */
    abilities: Abilities;
    hp: number;
    maxHp: number;
  };
  startingItems: string[];
  features: Array<{
    id: string;
    name: string;
    description: string;
  }>;
}

/**
 * GET /api/worlds/[worldId]/archetypes
 * Fetch archetypes from a world pack
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;

  try {
    const db = getDb(DB_PATH);

    // Fetch the compiled world data
    const compiledJson = getWorldCompiled(db, worldId);

    if (!compiledJson) {
      return NextResponse.json({ error: "World not found", archetypes: [] }, { status: 404 });
    }

    let compiled: {
      archetypes?: Record<
        string,
        {
          id?: string;
          name?: string;
          tagline?: string;
          description?: string;
          playstyle?: string;
          background?: string;
          images?: unknown;
          starting?: {
            abilities?: unknown;
            hp?: number;
            maxHp?: number;
          };
          startingItems?: string[];
          features?: Array<{ id?: string; name?: string; description?: string }>;
        }
      >;
      rules?: WorldRulesConfig;
    };

    try {
      compiled = JSON.parse(compiledJson);
    } catch {
      return NextResponse.json(
        { error: "World has invalid compiled data", archetypes: [] },
        { status: 404 }
      );
    }

    // Extract archetypes from compiled data
    const archetypesRecord = compiled.archetypes ?? {};
    const archetypes: ArchetypeResponse[] = [];

    for (const [id, archetype] of Object.entries(archetypesRecord)) {
      if (!archetype || typeof archetype !== "object") {
        continue;
      }

      const starting = archetype.starting ?? {};
      const abilities = buildCharacterAbilities(
        ArchetypeAbilitiesSchema.parse(starting.abilities),
        compiled.rules
      );

      archetypes.push({
        id: archetype.id ?? id,
        name: archetype.name ?? id,
        tagline: archetype.tagline ?? "",
        description: archetype.description ?? "",
        playstyle: archetype.playstyle ?? "",
        imageUrl: resolveWorldImage({ images: archetype.images, role: "portrait" })?.image.url,
        starting: {
          abilities,
          hp: starting.hp ?? 10,
          maxHp: starting.maxHp ?? starting.hp ?? 10,
        },
        startingItems: archetype.startingItems ?? [],
        features: (archetype.features ?? []).map((f, index) => ({
          id: f?.id ?? `feature-${index}`,
          name: f?.name ?? "Unknown Feature",
          description: f?.description ?? "",
        })),
      });
    }

    // Attach image URLs from world media manifest. Storage stores
    // entityType in singular form ("archetype"); see
    // packages/storage/src/schemas/media.ts MediaEntrySchema enum and
    // entity-image-gen.ts → singularOf() conversion before write.
    try {
      const allMedia = await worldMedia.list(worldId);
      for (const arch of archetypes) {
        const img = resolveWorldImage({
          worldId,
          media: allMedia.filter((m) => m.entityType === "archetype" && m.entityId === arch.id),
          role: "portrait",
          alt: arch.name,
        });
        if (img) arch.imageUrl = img.image.url;
      }
    } catch (err) {
      console.warn(`[/api/worlds/${worldId}/archetypes] media lookup failed:`, err);
    }

    return NextResponse.json({ archetypes });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/archetypes] Error:`, err);
    return NextResponse.json(
      { error: "Failed to fetch archetypes", archetypes: [] },
      { status: 500 }
    );
  }
}
