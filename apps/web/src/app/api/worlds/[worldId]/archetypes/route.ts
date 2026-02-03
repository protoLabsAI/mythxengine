import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

/**
 * Archetype type for API response
 */
interface ArchetypeResponse {
  id: string;
  name: string;
  tagline: string;
  description: string;
  playstyle: string;
  starting: {
    abilities: {
      STR: number;
      AGI: number;
      WIT: number;
      CON: number;
    };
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
export async function GET(
  request: Request,
  { params }: { params: Promise<{ worldId: string }> }
) {
  const { worldId } = await params;

  try {
    const payload = await getPayload({ config });

    // Fetch the world by packId
    const result = await payload.find({
      collection: "worlds",
      where: {
        packId: { equals: worldId },
      },
      limit: 1,
    });

    if (result.docs.length === 0) {
      return NextResponse.json(
        { error: "World not found", archetypes: [] },
        { status: 404 }
      );
    }

    const world = result.docs[0];

    // Check for compiled data
    if (!world.compiled || typeof world.compiled !== "object") {
      return NextResponse.json(
        { error: "World has no compiled data", archetypes: [] },
        { status: 404 }
      );
    }

    const compiled = world.compiled as {
      archetypes?: Record<
        string,
        {
          id?: string;
          name?: string;
          tagline?: string;
          description?: string;
          playstyle?: string;
          background?: string;
          starting?: {
            abilities?: { STR?: number; AGI?: number; WIT?: number; CON?: number };
            hp?: number;
            maxHp?: number;
          };
          startingItems?: string[];
          features?: Array<{ id?: string; name?: string; description?: string }>;
        }
      >;
    };

    // Extract archetypes from compiled data
    const archetypesRecord = compiled.archetypes ?? {};
    const archetypes: ArchetypeResponse[] = [];

    for (const [id, archetype] of Object.entries(archetypesRecord)) {
      if (!archetype || typeof archetype !== "object") {
        continue;
      }

      const starting = archetype.starting ?? {};
      const abilities = starting.abilities ?? {};

      archetypes.push({
        id: archetype.id ?? id,
        name: archetype.name ?? id,
        tagline: archetype.tagline ?? "",
        description: archetype.description ?? "",
        playstyle: archetype.playstyle ?? "",
        starting: {
          abilities: {
            STR: abilities.STR ?? 0,
            AGI: abilities.AGI ?? 0,
            WIT: abilities.WIT ?? 0,
            CON: abilities.CON ?? 0,
          },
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

    return NextResponse.json({ archetypes });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/archetypes] Error:`, err);
    return NextResponse.json(
      { error: "Failed to fetch archetypes", archetypes: [] },
      { status: 500 }
    );
  }
}
