/**
 * Generate World Images Tool (Shared)
 *
 * Pre-bakes portrait images for world pack entities (archetypes by default)
 * during world creation. Calls pixelgen directly via HTTP — synchronous,
 * not via the event bus — so images are ready at character select.
 *
 * Run after assemble_world_pack.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { DEFAULT_NEGATIVE_PROMPT, RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";

/** pixelgen base URL */
const PIXELGEN_URL = process.env.PIXELGEN_URL || "http://localhost:7863";

/**
 * Input schema for generate_world_images
 */
export const GenerateWorldImagesInputSchema = z.object({
  packId: z.string().describe("World pack ID to generate images for"),
  entityTypes: z
    .array(z.string())
    .optional()
    .default(["archetype"])
    .describe('Entity types to generate images for (default: ["archetype"])'),
});

export type GenerateWorldImagesInput = z.infer<typeof GenerateWorldImagesInputSchema>;

/**
 * Per-entity generation result
 */
export interface GenerateWorldImagesDetail {
  entityType: string;
  entityId: string;
  status: "generated" | "cached" | "failed";
  imageUrl?: string;
}

/**
 * Output type for generate_world_images
 */
export interface GenerateWorldImagesOutput {
  generated: number;
  cached: number;
  failed: number;
  details: GenerateWorldImagesDetail[];
}

/**
 * Build a portrait prompt for an archetype
 */
function buildArchetypePortraitPrompt(
  name: string,
  description?: string,
  visualDescription?: string,
  worldAesthetic?: string
): string {
  const parts: string[] = [];

  const stylePrefix = resolveStylePrefix(undefined, worldAesthetic);
  if (stylePrefix) parts.push(stylePrefix + " portrait");

  parts.push(`portrait of ${name}`);

  const appearance = visualDescription || description;
  if (appearance) {
    const firstSentence = appearance.split(/[.!?]/)[0].trim();
    if (firstSentence) {
      parts.push(firstSentence);
    }
  }

  parts.push("bust shot, detailed face, fantasy character");

  return parts.join(", ");
}

/**
 * Call pixelgen synchronously and return the image buffer
 */
async function callPixelgen(prompt: string, seed: number): Promise<Buffer> {
  const body = {
    prompt,
    negative_prompt: DEFAULT_NEGATIVE_PROMPT,
    width: RESOLUTION_PRESETS.portrait.width,
    height: RESOLUTION_PRESETS.portrait.height,
    steps: 4,
    cfg_scale: 1.5,
    quality: "lightning",
    pixel_cleanup: true,
    upscale_factor: 4,
    seed,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(`${PIXELGEN_URL}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`pixelgen HTTP ${response.status}: ${await response.text()}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate world images tool definition
 */
export const generateWorldImagesTool = defineSharedTool({
  name: "generate_world_images",
  description:
    "Generate images for world pack entities (archetype portraits by default). Run after assemble_world_pack to pre-bake character select images.",
  inputSchema: GenerateWorldImagesInputSchema,

  handler: async (input, ctx): Promise<GenerateWorldImagesOutput> => {
    const worldPack = await ctx.worldPacks.get(input.packId);
    if (!worldPack) {
      throw new Error(`World pack not found: ${input.packId}`);
    }

    const pack = worldPack as {
      meta?: { aesthetic?: { visualStyle?: string } };
      archetypes?: Record<
        string,
        { id: string; name: string; description: string; visualDescription?: string }
      >;
    };

    const worldAesthetic = pack.meta?.aesthetic?.visualStyle;

    const details: GenerateWorldImagesDetail[] = [];
    let generated = 0;
    let cached = 0;
    let failed = 0;

    const entityTypes = input.entityTypes ?? ["archetype"];

    for (const entityType of entityTypes) {
      if (entityType === "archetype") {
        const archetypes = pack.archetypes ? Object.values(pack.archetypes) : [];

        for (const archetype of archetypes) {
          const archetypeId = archetype.id;

          // Check cache first
          if (ctx.worldMedia) {
            try {
              const existing = await ctx.worldMedia.listByEntity(
                input.packId,
                "archetype",
                archetypeId
              );
              const match = existing.find((e) => e.role === "portrait");
              if (match) {
                cached++;
                details.push({
                  entityType: "archetype",
                  entityId: archetypeId,
                  status: "cached",
                  imageUrl: `/api/media/world/${input.packId}/${match.filename}`,
                });
                continue;
              }
            } catch (err) {
              // Cache check failure is non-fatal — log and proceed to generate
              console.debug(
                `generate_world_images: cache check failed for ${entityType}/${archetypeId}:`,
                err instanceof Error ? err.message : String(err)
              );
            }
          }

          // Generate portrait
          try {
            const prompt = buildArchetypePortraitPrompt(
              archetype.name,
              archetype.description,
              archetype.visualDescription,
              worldAesthetic
            );

            const seed = Math.floor(Math.random() * 2 ** 31);
            const imageBuffer = await callPixelgen(prompt, seed);

            const mediaId = randomUUID();
            const filename = `archetype_${archetypeId.slice(0, 16)}_${seed}.png`;

            let imageUrl: string | undefined;

            if (ctx.worldMedia) {
              await ctx.worldMedia.save(
                input.packId,
                {
                  id: mediaId,
                  filename,
                  mimeType: "image/png",
                  entityType: "archetype",
                  entityId: archetypeId,
                  role: "portrait",
                  sizeBytes: imageBuffer.byteLength,
                  createdAt: new Date().toISOString(),
                },
                imageBuffer
              );
              // Always build public API URL — save() returns a filesystem path
              imageUrl = `/api/media/world/${input.packId}/${filename}`;
            }

            generated++;
            details.push({
              entityType: "archetype",
              entityId: archetypeId,
              status: "generated",
              imageUrl,
            });
          } catch (err) {
            console.error(
              `generate_world_images: failed for archetype ${archetypeId}:`,
              err instanceof Error ? err.message : String(err)
            );
            failed++;
            details.push({
              entityType: "archetype",
              entityId: archetypeId,
              status: "failed",
            });
          }
        }
      }
      // Future entity types (npc, monster, etc.) can be added here
    }

    return { generated, cached, failed, details };
  },
});
