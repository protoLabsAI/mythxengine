/**
 * POST /api/worlds/[worldId]/archetypes/[archetypeId]/image
 *
 * Generate (or regenerate) a portrait image for an archetype.
 * Calls pixelgen directly, saves to WorldMediaManager.
 * Returns { imageUrl } on success.
 */

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb, getWorldCompiled, WorldMediaManager } from "@rpg-mcp/storage";
import { DB_PATH, DATA_DIR } from "@/lib/data-paths";

const DEFAULT_NEGATIVE_PROMPT =
  "blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality";
const BASE_STYLE = "16-bit pixel art, retro RPG style";

const PIXELGEN_URL = process.env.PIXELGEN_URL || "http://localhost:7863";
const worldMedia = new WorldMediaManager(DATA_DIR);

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ worldId: string; archetypeId: string }> }
) {
  const { worldId, archetypeId } = await params;

  try {
    // Load world pack to get archetype data and aesthetic
    const db = getDb(DB_PATH);
    const compiledJson = getWorldCompiled(db, worldId);
    if (!compiledJson) {
      return NextResponse.json({ error: "World not found" }, { status: 404 });
    }

    const compiled = JSON.parse(compiledJson) as {
      meta?: { aesthetic?: { visualStyle?: string } };
      archetypes?: Record<
        string,
        { id: string; name: string; description?: string; visualDescription?: string }
      >;
    };

    const archetype = compiled.archetypes?.[archetypeId];
    if (!archetype) {
      return NextResponse.json({ error: "Archetype not found" }, { status: 404 });
    }

    // Build prompt
    const worldAesthetic = compiled.meta?.aesthetic?.visualStyle;
    const stylePrefix = worldAesthetic ? `${BASE_STYLE}, ${worldAesthetic}` : BASE_STYLE;
    const appearance = archetype.visualDescription || archetype.description || "";
    const firstSentence = appearance.split(/[.!?]/)[0].trim();

    const promptParts = [
      `${stylePrefix} portrait`,
      `portrait of ${archetype.name}`,
      firstSentence,
      "bust shot, detailed face, fantasy character",
    ].filter(Boolean);
    const prompt = promptParts.join(", ");

    // Call pixelgen
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);

    let response: Response;
    try {
      response = await fetch(`${PIXELGEN_URL}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          negative_prompt: DEFAULT_NEGATIVE_PROMPT,
          width: 768,
          height: 768,
          steps: 4,
          cfg_scale: 1.5,
          quality: "lightning",
          pixel_cleanup: true,
          upscale_factor: 4,
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return NextResponse.json({ error: `pixelgen error: ${text}` }, { status: 502 });
    }

    const seed = parseInt(response.headers.get("X-Seed") || "0", 10);
    const imageBuffer = Buffer.from(await response.arrayBuffer());
    const mediaId = randomUUID();
    const filename = `archetype_${archetypeId.slice(0, 16)}_${seed}.png`;

    // Delete old image for this archetype (if any)
    try {
      const existing = await worldMedia.listByEntity(worldId, "archetype", archetypeId);
      for (const old of existing) {
        await worldMedia.delete(worldId, old.id);
      }
    } catch {
      // Non-fatal
    }

    // Save new image
    await worldMedia.save(
      worldId,
      {
        id: mediaId,
        filename,
        mimeType: "image/png",
        entityType: "archetype",
        entityId: archetypeId,
        role: "portrait",
        sizeBytes: imageBuffer.length,
        createdAt: new Date().toISOString(),
      },
      imageBuffer
    );

    const imageUrl = `/api/media/world/${worldId}/${filename}`;
    return NextResponse.json({ imageUrl, seed, prompt });
  } catch (err) {
    console.error(`[archetype-image] Failed for ${archetypeId}:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Generation failed" },
      { status: 500 }
    );
  }
}
