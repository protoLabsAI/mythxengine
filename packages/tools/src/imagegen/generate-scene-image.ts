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

/**
 * Input schema for generate_scene_image
 */
export const GenerateSceneImageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  locationId: z
    .string()
    .optional()
    .describe("Location ID from world pack (uses location description for prompt)"),
  prompt: z
    .string()
    .optional()
    .describe("Custom image prompt (overrides auto-generated prompt)"),
  style: z
    .string()
    .optional()
    .describe("Visual style hint (e.g. '16-bit pixel art', 'watercolor')"),
  quality: z
    .enum(["lightning", "fast", "standard", "highest"])
    .optional()
    .default("lightning")
    .describe("Image quality preset (lightning=0.5s, fast=4s, standard=6s, highest=10s)"),
  caption: z
    .string()
    .optional()
    .describe("Caption to display with the image"),
});

export type GenerateSceneImageInput = z.infer<
  typeof GenerateSceneImageInputSchema
>;

/**
 * Output type for generate_scene_image
 */
export interface GenerateSceneImageOutput {
  requestId: string;
  prompt: string;
  quality: string;
  message: string;
}

/**
 * Quality preset configurations
 */
const QUALITY_PRESETS: Record<
  string,
  { steps: number; cfgScale: number }
> = {
  lightning: { steps: 4, cfgScale: 1.5 },
  fast: { steps: 25, cfgScale: 7.0 },
  standard: { steps: 30, cfgScale: 7.5 },
  highest: { steps: 40, cfgScale: 8.0 },
};

/**
 * Build a scene image prompt from location data and world aesthetic
 */
function buildScenePrompt(
  locationName: string,
  locationDescription?: string,
  atmosphere?: string,
  style?: string,
  features?: string[]
): string {
  const parts: string[] = [];

  // Style prefix
  const stylePrefix = style || "16-bit pixel art, retro RPG style";
  parts.push(stylePrefix);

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
  parts.push("detailed environment, vibrant colors, fantasy RPG");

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
    "Generate a scene image for the current location. Triggers SDXL image generation and displays the result in MediaStage. Use when the party arrives at a new location or during dramatic scene transitions.",
  inputSchema: GenerateSceneImageInputSchema,

  handler: async (input, ctx): Promise<GenerateSceneImageOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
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
          location.features
        );
      } else {
        // Location not found in generated content, use ID as name
        imagePrompt = buildScenePrompt(input.locationId, undefined, undefined, input.style);
      }
    } else {
      // No location or prompt - use generic scene prompt
      imagePrompt = buildScenePrompt(
        "mysterious location",
        undefined,
        undefined,
        input.style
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
        width: 1024,
        height: 768, // Landscape for scene images
        steps: preset.steps,
        cfgScale: preset.cfgScale,
        quality,
        worldPackId: session.worldPackId,
        entityType: input.locationId ? "location" : undefined,
        entityId: input.locationId,
        imageRole: "scene",
        pixelCleanup: true,
        pixelUpscale: 2,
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
      message: `Scene image generation started (${quality} quality). The image will appear in the MediaStage when ready.`,
    };
  },
});
