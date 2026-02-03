import { NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@/payload.config";

/**
 * GET /api/worlds/[worldId]/name-suggestions
 * Extract first names from world pack NPCs for character name suggestions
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
      return NextResponse.json({ suggestions: [] });
    }

    const world = result.docs[0];

    // Check for compiled data
    if (!world.compiled || typeof world.compiled !== "object") {
      return NextResponse.json({ suggestions: [] });
    }

    const compiled = world.compiled as {
      npcs?: Record<string, { name?: string }>;
    };

    // Extract first names from NPCs
    const npcNames = Object.values(compiled.npcs ?? {})
      .map((npc) => {
        const name = npc.name ?? "";
        // Extract first name (before first space)
        const firstName = name.split(" ")[0];
        return firstName;
      })
      .filter((name) => name.length >= 2);

    // Deduplicate and shuffle
    const uniqueNames = [...new Set(npcNames)];
    const shuffled = uniqueNames.sort(() => Math.random() - 0.5);

    // Return 4-6 suggestions
    const suggestions = shuffled.slice(0, 6);

    return NextResponse.json({ suggestions });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/name-suggestions] Error:`, err);
    return NextResponse.json({ suggestions: [] });
  }
}
