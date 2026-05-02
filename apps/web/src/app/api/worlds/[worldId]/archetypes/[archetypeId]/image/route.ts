/**
 * POST /api/worlds/[worldId]/archetypes/[archetypeId]/image
 *
 * Generate (or regenerate) a portrait image for an archetype. Thin
 * wrapper around the shared entity-image-gen helper — preserved as a
 * type-specific URL so the character-creation flow (which already calls
 * this endpoint) keeps working unchanged.
 *
 * For new code, prefer the unified
 *   POST /api/worlds/[worldId]/entity-image?type=archetypes&entityId=...
 * endpoint, which handles every image-bearing entity type with the same
 * code path.
 *
 * Returns { imageUrl, seed, prompt } — same shape as before, the helper's
 * additional `role` field is omitted to keep the response strictly
 * backwards-compatible.
 */

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@mythxengine/storage";
import { DB_PATH } from "@/lib/data-paths";
import { getWorldMediaManager } from "@/lib/sqlite-tool-context";
import { generateEntityImage, EntityImageGenError } from "@/lib/entity-image-gen";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ worldId: string; archetypeId: string }> }
) {
  const { worldId, archetypeId } = await params;

  try {
    const result = await generateEntityImage({
      worldId,
      entityType: "archetypes",
      entityId: archetypeId,
      db: getDb(DB_PATH),
      worldMedia: getWorldMediaManager(),
    });
    // Strip the `role` field for response-shape compatibility with the
    // pre-refactor character-creation client.
    return NextResponse.json({
      imageUrl: result.imageUrl,
      seed: result.seed,
      prompt: result.prompt,
    });
  } catch (err) {
    if (err instanceof EntityImageGenError) {
      // The legacy endpoint mapped not-found to its own messages; preserve
      // them so existing UI error-banner copy doesn't change.
      if (err.status === 404 && err.message.startsWith("Entity")) {
        return NextResponse.json({ error: "Archetype not found" }, { status: 404 });
      }
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error(`[archetype-image] Failed for ${archetypeId}:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Generation failed" },
      { status: 500 }
    );
  }
}
