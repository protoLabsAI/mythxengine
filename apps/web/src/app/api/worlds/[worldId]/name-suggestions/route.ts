import { NextResponse } from "next/server";
import { generateObject } from "ai";
import { z } from "zod";
import { getDb, getWorldCompiled } from "@mythxengine/storage";
import { getModel } from "@/lib/ai-provider";
import { DB_PATH } from "@/lib/data-paths";
import { getTelemetryConfig } from "@/lib/langfuse";

/**
 * One model attempt per request, not the AI SDK's default three
 * (`maxRetries: 2`, backing off 2s then 4s). A name suggestion is not worth
 * more: every failure already has an answer — stock names from the catch
 * below, the class name in the solo wizard, and the name step's refresh
 * button for a deliberate retry. Retries would add up to 6s of backoff to
 * the name step (and to a wizard submit waiting to fill a blank name) plus
 * two more billed calls, and rescue nothing from a hard refusal like the
 * 2026-09-09 subscription gate (#722).
 */
const NAME_SUGGESTION_MAX_RETRIES = 0;

/**
 * GET /api/worlds/[worldId]/name-suggestions?archetypeId=xxx&count=4
 *
 * Generate thematic character names. Routes through the player-researcher
 * (fast tier) role. Pulls world context (genre, setting, tone) and
 * optional archetype to produce names that fit the world and class.
 *
 * The request's abort signal is forwarded to the model call, so a caller
 * that goes away (the solo wizard unmounting) stops the upstream work
 * instead of leaving it to run out.
 */
export async function GET(request: Request, { params }: { params: Promise<{ worldId: string }> }) {
  const { worldId } = await params;
  const url = new URL(request.url);
  const archetypeId = url.searchParams.get("archetypeId");
  const count = Math.min(parseInt(url.searchParams.get("count") ?? "4", 10) || 4, 8);

  try {
    const db = getDb(DB_PATH);

    // Extract world context for the prompt
    let worldContext = "an interactive story world";
    let archetypeContext = "";
    try {
      const compiledJson = getWorldCompiled(db, worldId);
      if (compiledJson) {
        const compiled = JSON.parse(compiledJson) as {
          seed?: { name?: string; genre?: string; tone?: string; premise?: string };
          meta?: {
            name?: string;
            tagline?: string;
            aesthetic?: { tone?: string; themes?: string[] };
          };
          archetypes?: Record<string, { id: string; name: string; tagline?: string }>;
        };
        // Try seed first, fall back to meta (different world pack formats)
        const seed = compiled.seed;
        const meta = compiled.meta;
        if (seed) {
          const parts = [
            seed.name && `"${seed.name}"`,
            seed.genre && `genre: ${seed.genre}`,
            seed.tone && `tone: ${seed.tone}`,
            seed.premise && `premise: ${seed.premise.slice(0, 200)}`,
          ].filter(Boolean);
          if (parts.length > 0) worldContext = parts.join(", ");
        } else if (meta) {
          const parts = [
            meta.name && `"${meta.name}"`,
            meta.tagline && `(${meta.tagline})`,
            meta.aesthetic?.tone && `tone: ${meta.aesthetic.tone}`,
            meta.aesthetic?.themes?.length && `themes: ${meta.aesthetic.themes.join(", ")}`,
          ].filter(Boolean);
          if (parts.length > 0) worldContext = parts.join(", ");
        }
        // Resolve archetype name if provided. WorldContentPackSchema
        // stores archetypes as `z.record(...)` (id-keyed object), so a
        // direct lookup beats Object.values + find.
        if (archetypeId && compiled.archetypes) {
          const arch = compiled.archetypes[archetypeId];
          if (arch) {
            archetypeContext = ` The character is a ${arch.name}${arch.tagline ? ` (${arch.tagline})` : ""}.`;
          }
        }
      }
    } catch (e) {
      console.warn(`[name-suggestions] Failed to load world context for ${worldId}:`, e);
    }

    // Pass the fast-tier role so the model resolver picks the cheap path
    // for this autocomplete-style endpoint. Without a role, the resolver
    // defaults to "orchestrator" (smart tier), which regresses latency
    // and cost on every keystroke.
    const model = getModel(undefined, "player-researcher");

    const { object } = await generateObject({
      model,
      maxRetries: NAME_SUGGESTION_MAX_RETRIES,
      abortSignal: request.signal,
      schema: z.object({
        names: z
          .array(z.string())
          .describe(`${count} unique character names that belong in this specific world`),
      }),
      ...getTelemetryConfig("name-suggestions", { worldId }),
      prompt: `Generate ${count} unique character names for: ${worldContext}.${archetypeContext}

CRITICAL: Names MUST match the world's setting, genre, and tone. Read the world description carefully and generate names that sound like they BELONG in that specific world. Do NOT default to fantasy names.

Examples of matching names to worlds:
- Bar/pub simulator → "Tony Moretti", "Sal", "Dee Gallagher", "Jimbo" (real-world casual)
- Simpsons parody → "Bart McCallister", "Lurleen Grimes", "Gil Hammerfist"
- Noir detective → "Jack Slate", "Vera Coldwell", "Dutch"
- Sci-fi → "Kira-7", "Vex Marlowe", "Proxy"
- High fantasy → "Aldric Stoneguard", "Lyra Moonwhisper"
- Modern day → "Marcus Chen", "Ava Brooks", "DJ"
- Horror → "Silas Crane", "Ruth", "Wren Blackwood"

If the world is set in modern/real-world, use normal human names. Only use fantastical names for fantastical worlds. Just names, no descriptions.`,
      maxOutputTokens: 150,
    });

    // Normalize: trim, filter empty, deduplicate
    const seen = new Set<string>();
    const deduped: string[] = [];
    for (const name of object.names) {
      const trimmed = name.trim();
      const lower = trimmed.toLowerCase();
      if (trimmed && !seen.has(lower)) {
        seen.add(lower);
        deduped.push(trimmed);
      }
    }

    return NextResponse.json({ suggestions: deduped.slice(0, count) });
  } catch (err) {
    // An abort means the caller left, not that the model failed — keep it
    // out of the error log so real upstream failures stay visible.
    if (!request.signal.aborted) {
      console.error(`[/api/worlds/${worldId}/name-suggestions] Error:`, err);
    }
    const fallbacks = ["Rook", "Jinx", "Dutch", "Vex", "Sparks", "Thorn"];
    const shuffled = fallbacks.sort(() => Math.random() - 0.5);
    return NextResponse.json({ suggestions: shuffled.slice(0, count) });
  }
}
