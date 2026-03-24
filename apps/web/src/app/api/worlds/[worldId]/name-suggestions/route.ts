import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb, getWorldCompiled } from "@rpg-mcp/storage";
import { getAnthropicModel } from "@/lib/ai-provider";
import { DB_PATH } from "@/lib/data-paths";

/**
 * GET /api/worlds/[worldId]/name-suggestions
 *
 * Generate thematic character names using a fast AI model.
 * Pulls world context (genre, setting, tone) from the world pack
 * to produce names that fit the world.
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;

  try {
    // Extract world context for the prompt
    let worldContext = "a fantasy RPG world";
    try {
      const db = getDb(DB_PATH);
      const compiledJson = getWorldCompiled(db, worldId);
      if (compiledJson) {
        const compiled = JSON.parse(compiledJson) as {
          seed?: { name?: string; genre?: string; tone?: string; premise?: string };
        };
        const seed = compiled.seed;
        if (seed) {
          const parts = [
            seed.name && `"${seed.name}"`,
            seed.genre && `genre: ${seed.genre}`,
            seed.tone && `tone: ${seed.tone}`,
            seed.premise && `premise: ${seed.premise.slice(0, 150)}`,
          ].filter(Boolean);
          if (parts.length > 0) worldContext = parts.join(", ");
        }
      }
    } catch {
      // Fall back to generic context
    }

    const model = getAnthropicModel("claude-haiku-4-5-20251001");

    const { object } = await generateObject({
      model,
      schema: z.object({
        names: z.array(z.string()).describe("4-6 unique character names fitting the world"),
      }),
      prompt: `Generate 4-6 unique player character names for ${worldContext}. Names should be memorable, 1-2 words, and feel like protagonist names (not NPC names). Mix styles: some cool/edgy, some grounded, some with flavor. Just names, no descriptions.`,
      maxOutputTokens: 100,
    });

    return NextResponse.json({ suggestions: object.names.slice(0, 6) });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/name-suggestions] Error:`, err);
    // Fallback: return generic names
    const fallbacks = ["Kael", "Vesper", "Mira", "Thorne", "Ash", "Solene"];
    const shuffled = fallbacks.sort(() => Math.random() - 0.5);
    return NextResponse.json({ suggestions: shuffled.slice(0, 4) });
  }
}
