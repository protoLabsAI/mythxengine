/**
 * Generate Portrait Tool (Shared)
 *
 * Agent-callable tool that triggers NPC/character portrait generation
 * via the SDXL pipeline. Builds a portrait prompt from NPC data and
 * world aesthetic, then emits an IMAGEGEN_REQUEST event.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { emitImageGenRequest, emitImageGenStarted } from "../events/index.js";
import { DEFAULT_NEGATIVE_PROMPT, RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";

/**
 * Input schema for generate_portrait
 */
export const GeneratePortraitInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  npcId: z.string().optional().describe("NPC ID from world pack (uses NPC description for prompt)"),
  characterId: z
    .string()
    .optional()
    .describe("Player character ID (for player portrait generation)"),
  name: z.string().optional().describe("Character name (used if no NPC/character ID)"),
  description: z
    .string()
    .optional()
    .describe("Character appearance description (used if no NPC/character ID)"),
  prompt: z
    .string()
    .optional()
    .describe("Custom portrait prompt (overrides auto-generated prompt)"),
  style: z.string().optional().describe("Visual style hint (e.g. '16-bit pixel art portrait')"),
  quality: z
    .enum(["lightning"])
    .optional()
    .default("lightning")
    .describe("Image quality preset (lightning only — ~0.25s via pixelgen)"),
});

export type GeneratePortraitInput = z.infer<typeof GeneratePortraitInputSchema>;

/**
 * Output type for generate_portrait
 */
export interface GeneratePortraitOutput {
  requestId: string;
  prompt: string;
  quality: string;
  entityType: "npc" | "archetype";
  entityId?: string;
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
 * Build a portrait prompt from NPC data
 */
function buildPortraitPrompt(
  name: string,
  description?: string,
  role?: string,
  species?: string,
  style?: string,
  worldAesthetic?: string
): string {
  const parts: string[] = [];

  // Style prefix (from presets or custom)
  const stylePrefix = resolveStylePrefix(style, worldAesthetic);
  if (stylePrefix) parts.push(stylePrefix + " portrait");

  // Character details
  parts.push(`portrait of ${name}`);

  if (species && species !== "human") {
    parts.push(species);
  }

  if (role) {
    parts.push(role);
  }

  if (description) {
    // Take first sentence for conciseness
    const firstSentence = description.split(/[.!?]/)[0].trim();
    if (firstSentence) {
      parts.push(firstSentence);
    }
  }

  // Portrait quality boosters
  parts.push("bust shot, detailed face, fantasy character");

  return parts.join(", ");
}

/**
 * Get NPC from session's generated content
 */
function getNPC(
  session: {
    generation?: {
      generatedContent: { npcs: unknown[] };
    };
  },
  npcId: string
): {
  id: string;
  name: string;
  description: string;
  role: string;
  species?: string;
} | null {
  if (!session.generation?.generatedContent?.npcs) {
    return null;
  }
  const npcs = session.generation.generatedContent.npcs as Array<{
    id: string;
    name: string;
    description: string;
    role: string;
    species?: string;
  }>;
  return npcs.find((n) => n.id === npcId) || null;
}

/**
 * Generate portrait tool definition
 */
export const generatePortraitTool = defineSharedTool({
  name: "generate_portrait",
  description:
    "Generate a portrait image for an NPC or character. Triggers SDXL image generation. Use when introducing a new NPC or when the player first meets a character.",
  inputSchema: GeneratePortraitInputSchema,

  handler: async (input, ctx): Promise<GeneratePortraitOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Determine entity type and ID
    let entityType: "npc" | "archetype" = "npc";
    let entityId = input.npcId;

    if (input.characterId) {
      entityType = "archetype";
      entityId = input.characterId;
    }

    // Check world pack media cache
    const worldPackId = session.worldPackId;
    if (worldPackId && entityId && ctx.worldMedia) {
      const cached = await ctx.worldMedia.listByEntity(worldPackId, entityType, entityId);
      const match = cached.find((e) => e.role === "portrait");
      if (match) {
        return {
          requestId: randomUUID(),
          prompt: "(cached)",
          quality: "lightning",
          entityType,
          entityId,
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
      imagePrompt = input.prompt;
    } else if (input.npcId) {
      const npc = getNPC(session, input.npcId);
      if (npc) {
        imagePrompt = buildPortraitPrompt(
          npc.name,
          npc.description,
          npc.role,
          npc.species,
          input.style,
          worldAesthetic
        );
      } else {
        imagePrompt = buildPortraitPrompt(
          input.name || input.npcId,
          input.description,
          undefined,
          undefined,
          input.style,
          worldAesthetic
        );
      }
    } else {
      // Use provided name/description
      imagePrompt = buildPortraitPrompt(
        input.name || "mysterious figure",
        input.description,
        undefined,
        undefined,
        input.style,
        worldAesthetic
      );
    }

    const requestId = randomUUID();
    const quality = input.quality || "lightning";
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.lightning;

    // Emit the image generation request
    emitImageGenRequest(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        mode: "txt2img",
        prompt: imagePrompt,
        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
        width: RESOLUTION_PRESETS.portrait.width,
        height: RESOLUTION_PRESETS.portrait.height,
        steps: preset.steps,
        cfgScale: preset.cfgScale,
        quality,
        worldPackId: session.worldPackId,
        entityType,
        entityId,
        imageRole: "portrait",
        pixelCleanup: true,
        pixelUpscale: 4,
      },
      "generate_portrait"
    );

    // Notify the session
    emitImageGenStarted(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        entityType,
        entityId,
        imageRole: "portrait",
        prompt: imagePrompt,
      },
      "generate_portrait"
    );

    return {
      requestId,
      prompt: imagePrompt,
      quality,
      entityType,
      entityId,
      message: `Portrait generation started for ${input.name || input.npcId || "character"} (${quality} quality).`,
    };
  },
});
