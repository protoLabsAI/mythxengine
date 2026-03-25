import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb, getWorldCompiled } from "@rpg-mcp/storage";
import { getAnthropicModel } from "@/lib/ai-provider";
import { DB_PATH } from "@/lib/data-paths";

/**
 * GET /api/worlds/[worldId]/name-suggestions?archetypeId=xxx&count=4
 *
 * Generate thematic character names using a fast AI model (haiku).
 * Pulls world context (genre, setting, tone) and optional archetype
 * to produce names that fit the world and class.
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const url = new URL(request.url);
  const archetypeId = url.searchParams.get("archetypeId");
  const count = Math.min(parseInt(url.searchParams.get("count") ?? "4", 10) || 4, 8);

  try {
    const db = getDb(DB_PATH);

    // Extract world context for the prompt
    let worldContext = "a fantasy RPG world";
    let archetypeContext = "";
    try {
      const compiledJson = getWorldCompiled(db, worldId);
      if (compiledJson) {
        const compiled = JSON.parse(compiledJson) as {
          seed?: { name?: string; genre?: string; tone?: string; premise?: string };
          archetypes?: Array<{ id: string; name: string; tagline?: string }>;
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
        // Resolve archetype name if provided
        if (archetypeId && compiled.archetypes) {
          const arch = compiled.archetypes.find((a) => a.id === archetypeId);
          if (arch) {
            archetypeContext = ` The character is a ${arch.name}${arch.tagline ? ` (${arch.tagline})` : ""}.`;
          }
        }
      }
    } catch {
      // Fall back to generic context
    }

    const model = getAnthropicModel("claude-haiku-4-5-20251001");

    const { object } = await generateObject({
      model,
      schema: z.object({
        names: z
          .array(z.string())
          .describe(`${count} unique character names fitting the world and class`),
      }),
      prompt: `Generate ${count} unique player character names for ${worldContext}.${archetypeContext} Names should be memorable, 1-2 words, and feel like protagonist names (not NPC names). Mix styles: some cool/edgy, some grounded, some with flavor. Just names, no descriptions.`,
      maxOutputTokens: 150,
    });

    return NextResponse.json({ suggestions: object.names.slice(0, count) });
  } catch (err) {
    console.error(`[/api/worlds/${worldId}/name-suggestions] Error:`, err);
    const fallbacks = ["Kael", "Vesper", "Mira", "Thorne", "Ash", "Solene"];
    const shuffled = fallbacks.sort(() => Math.random() - 0.5);
    return NextResponse.json({ suggestions: shuffled.slice(0, count) });
  }
}
