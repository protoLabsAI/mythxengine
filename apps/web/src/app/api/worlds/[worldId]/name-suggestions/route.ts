import { NextResponse } from "next/server";
import { getDb, getWorldCompiled } from "@rpg-mcp/storage";
import { join } from "path";

const DATA_DIR = process.env.RPG_MCP_DATA_DIR || join(process.cwd(), "data");
const DB_PATH = process.env.MYTHX_DB_PATH || join(DATA_DIR, "mythx.db");

/**
 * GET /api/worlds/[worldId]/name-suggestions
 * Extract first names from world pack NPCs for character name suggestions
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;

  try {
    const db = getDb(DB_PATH);

    // Fetch compiled world data
    const compiledJson = getWorldCompiled(db, worldId);

    if (!compiledJson) {
      return NextResponse.json({ suggestions: [] });
    }

    let compiled: {
      npcs?: Record<string, { name?: string }>;
    };

    try {
      compiled = JSON.parse(compiledJson);
    } catch {
      return NextResponse.json({ suggestions: [] });
    }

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
