/**
 * Generate Scene Image Tool (Shared)
 *
 * Agent-callable tool that triggers scene image generation via the SDXL pipeline.
 * Builds an image prompt from location data and world aesthetic, then emits
 * an IMAGEGEN_REQUEST event for the SDXL service to process.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { emitImageGenRequest, emitImageGenStarted } from "../events/index.js";
import { DEFAULT_NEGATIVE_PROMPT, RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";

/**
 * Input schema for generate_scene_image
 */
export const GenerateSceneImageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  locationId: z
    .string()
    .optional()
    .describe("Location ID from world pack (uses location description for prompt)"),
  prompt: z.string().optional().describe("Custom image prompt (overrides auto-generated prompt)"),
  style: z
    .string()
    .optional()
    .describe("Visual style hint (e.g. '16-bit pixel art', 'watercolor')"),
  quality: z
    .enum(["lightning"])
    .optional()
    .default("lightning")
    .describe("Image quality preset (lightning only — ~0.25s via pixelgen)"),
  caption: z.string().optional().describe("Caption to display with the image"),
});

export type GenerateSceneImageInput = z.infer<typeof GenerateSceneImageInputSchema>;

/**
 * Output type for generate_scene_image
 */
export interface GenerateSceneImageOutput {
  requestId: string;
  prompt: string;
  quality: string;
  message: string;
  imageUrl?: string;
}

/**
 * Quality preset configurations
 */
const QUALITY_PRESETS: Record<string, { steps: number; cfgScale: number }> = {
  lightning: { steps: 4, cfgScale: 1.5 },
};

/**
 * Build a scene image prompt from location data and world aesthetic
 */
function buildScenePrompt(
  locationName: string,
  locationDescription?: string,
  atmosphere?: string,
  style?: string,
  features?: string[],
  worldAesthetic?: string
): string {
  const parts: string[] = [];

  // Style prefix (from presets or custom)
  const stylePrefix = resolveStylePrefix(style, worldAesthetic);
  if (stylePrefix) parts.push(stylePrefix);

  // Location name and description
  parts.push(`scene of ${locationName}`);

  if (locationDescription) {
    // Take first sentence of description for conciseness
    const firstSentence = locationDescription.split(/[.!?]/)[0].trim();
    if (firstSentence) {
      parts.push(firstSentence);
    }
  }

  // Atmosphere
  if (atmosphere) {
    parts.push(`${atmosphere} atmosphere`);
  }

  // Notable features
  if (features && features.length > 0) {
    parts.push(features.slice(0, 3).join(", "));
  }

  // Common quality boosters for pixel art
  parts.push("detailed environment, fantasy RPG");

  return parts.join(", ");
}

/**
 * Get location from session's generated content
 */
function getLocation(
  session: {
    generation?: {
      generatedContent: { locations: unknown[] };
    };
  },
  locationId: string
): {
  id: string;
  name: string;
  description: string;
  atmosphere: string;
  type: string;
  features: string[];
} | null {
  if (!session.generation?.generatedContent?.locations) {
    return null;
  }
  const locations = session.generation.generatedContent.locations as Array<{
    id: string;
    name: string;
    description: string;
    atmosphere: string;
    type: string;
    features: string[];
  }>;
  return locations.find((l) => l.id === locationId) || null;
}

/**
 * Generate scene image tool definition
 */
export const generateSceneImageTool = defineSharedTool({
  name: "generate_scene_image",
  description:
    "Generate a scene image for the current location. Triggers SDXL image generation and displays the result in the chat. Use when the party arrives at a new location or during dramatic scene transitions.",
  inputSchema: GenerateSceneImageInputSchema,

  handler: async (input, ctx): Promise<GenerateSceneImageOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Check world pack media cache
    const worldPackId = session.worldPackId;
    if (worldPackId && input.locationId && ctx.worldMedia) {
      const cached = await ctx.worldMedia.listByEntity(worldPackId, "location", input.locationId);
      const match = cached.find((e) => e.role === "scene");
      if (match) {
        return {
          requestId: randomUUID(),
          prompt: "(cached)",
          quality: "lightning",
          message: `Image already cached.`,
          imageUrl: `/api/media/world/${worldPackId}/${match.filename}`,
        };
      }
    }

    // Load world aesthetic for style coherence
    let worldAesthetic: string | undefined;
    if (worldPackId) {
      const worldPack = await ctx.worldPacks.get(worldPackId);
      worldAesthetic = (worldPack as { meta?: { aesthetic?: { visualStyle?: string } } } | null)
        ?.meta?.aesthetic?.visualStyle;
    }

    // Build prompt
    let imagePrompt: string;

    if (input.prompt) {
      // Use custom prompt directly
      imagePrompt = input.prompt;
    } else if (input.locationId) {
      // Look up location and build prompt from its data
      const location = getLocation(session, input.locationId);
      if (location) {
        imagePrompt = buildScenePrompt(
          location.name,
          location.description,
          location.atmosphere,
          input.style,
          location.features,
          worldAesthetic
        );
      } else {
        // Location not found in generated content, use ID as name
        imagePrompt = buildScenePrompt(
          input.locationId,
          undefined,
          undefined,
          input.style,
          undefined,
          worldAesthetic
        );
      }
    } else {
      // No location or prompt - use generic scene prompt
      imagePrompt = buildScenePrompt(
        "mysterious location",
        undefined,
        undefined,
        input.style,
        undefined,
        worldAesthetic
      );
    }

    const requestId = randomUUID();
    const quality = input.quality || "lightning";
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.lightning;

    // Emit the image generation request to the SDXL service
    emitImageGenRequest(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        mode: "txt2img",
        prompt: imagePrompt,
        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
        width: RESOLUTION_PRESETS.scene.width,
        height: RESOLUTION_PRESETS.scene.height,
        steps: preset.steps,
        cfgScale: preset.cfgScale,
        quality,
        worldPackId: session.worldPackId,
        entityType: input.locationId ? "location" : undefined,
        entityId: input.locationId,
        imageRole: "scene",
        pixelCleanup: true,
        pixelUpscale: 4,
      },
      "generate_scene_image"
    );

    // Notify the session that image generation has started
    emitImageGenStarted(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        entityType: input.locationId ? "location" : undefined,
        entityId: input.locationId,
        imageRole: "scene",
        prompt: imagePrompt,
      },
      "generate_scene_image"
    );

    return {
      requestId,
      prompt: imagePrompt,
      quality,
      message: `Scene image generation started (${quality} quality). The image will appear in the chat when ready.`,
    };
  },
});
