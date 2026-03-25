/**
 * Generate Item Art Tool (Shared)
 *
 * Agent-callable tool that triggers item image generation via the SDXL pipeline.
 * Builds an item prompt from item data and world aesthetic, then emits
 * an IMAGEGEN_REQUEST event for the SDXL service to process.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { emitImageGenRequest, emitImageGenStarted } from "../events/index.js";
import { DEFAULT_NEGATIVE_PROMPT, RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";

/**
 * Input schema for generate_item_art
 */
export const GenerateItemArtInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  itemId: z
    .string()
    .optional()
    .describe("Item ID from world pack (uses item description for prompt)"),
  name: z.string().optional().describe("Item name (used if no item ID)"),
  description: z.string().optional().describe("Item appearance description (used if no item ID)"),
  itemType: z.string().optional().describe("Item type (weapon, armor, consumable, etc.)"),
  rarity: z.string().optional().describe("Item rarity (common, uncommon, rare, epic, legendary)"),
  prompt: z.string().optional().describe("Custom item prompt (overrides auto-generated prompt)"),
  style: z.string().optional().describe("Visual style hint (e.g. '16-bit pixel art icon')"),
  quality: z
    .enum(["lightning"])
    .optional()
    .default("lightning")
    .describe("Image quality preset (lightning only — ~0.25s via pixelgen)"),
});

export type GenerateItemArtInput = z.infer<typeof GenerateItemArtInputSchema>;

/**
 * Output type for generate_item_art
 */
export interface GenerateItemArtOutput {
  requestId: string;
  prompt: string;
  quality: string;
  entityType: "item";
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
 * Rarity glow effects for prompt enhancement
 */
const RARITY_EFFECTS: Record<string, string> = {
  common: "",
  uncommon: "faint green glow",
  rare: "blue magical aura",
  epic: "purple arcane energy",
  legendary: "golden radiant glow, divine light",
};

/**
 * Build an item art prompt from item data
 */
function buildItemPrompt(
  name: string,
  description?: string,
  itemType?: string,
  rarity?: string,
  style?: string,
  worldAesthetic?: string
): string {
  const parts: string[] = [];

  // Style prefix (from presets or custom)
  const stylePrefix = resolveStylePrefix(style, worldAesthetic);
  if (stylePrefix) parts.push(stylePrefix + " item icon");

  // Item identity
  parts.push(name);

  if (itemType) {
    parts.push(itemType);
  }

  if (description) {
    const firstSentence = description.split(/[.!?]/)[0].trim();
    if (firstSentence) {
      parts.push(firstSentence);
    }
  }

  // Rarity effect
  if (rarity && RARITY_EFFECTS[rarity]) {
    parts.push(RARITY_EFFECTS[rarity]);
  }

  // Quality boosters
  parts.push("centered composition, dark background, detailed, fantasy item");

  return parts.join(", ");
}

/**
 * Get item from session's world pack
 */
function getItem(
  session: {
    generation?: {
      generatedContent: { items?: unknown[] };
    };
  },
  itemId: string
): {
  id: string;
  name: string;
  description: string;
  type?: string;
  rarity?: string;
} | null {
  if (!session.generation?.generatedContent?.items) {
    return null;
  }
  const items = session.generation.generatedContent.items as Array<{
    id: string;
    name: string;
    description: string;
    type?: string;
    rarity?: string;
  }>;
  return items.find((i) => i.id === itemId) || null;
}

/**
 * Generate item art tool definition
 */
export const generateItemArtTool = defineSharedTool({
  name: "generate_item_art",
  description:
    "Generate an icon/art image for an item. Triggers SDXL image generation. Use when the player discovers a significant item or views item details.",
  inputSchema: GenerateItemArtInputSchema,

  handler: async (input, ctx): Promise<GenerateItemArtOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Check world pack media cache
    const worldPackId = session.worldPackId;
    if (worldPackId && input.itemId && ctx.worldMedia) {
      const cached = await ctx.worldMedia.listByEntity(worldPackId, "item", input.itemId);
      const match = cached.find((e) => e.role === "icon");
      if (match) {
        return {
          requestId: randomUUID(),
          prompt: "(cached)",
          quality: "lightning",
          entityType: "item",
          entityId: input.itemId,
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
    } else if (input.itemId) {
      const item = getItem(session, input.itemId);
      if (item) {
        imagePrompt = buildItemPrompt(
          item.name,
          item.description,
          item.type ?? input.itemType,
          item.rarity ?? input.rarity,
          input.style,
          worldAesthetic
        );
      } else {
        imagePrompt = buildItemPrompt(
          input.name || input.itemId,
          input.description,
          input.itemType,
          input.rarity,
          input.style,
          worldAesthetic
        );
      }
    } else {
      imagePrompt = buildItemPrompt(
        input.name || "mysterious item",
        input.description,
        input.itemType,
        input.rarity,
        input.style,
        worldAesthetic
      );
    }

    const requestId = randomUUID();
    const quality = input.quality || "lightning";
    const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.lightning;

    // Emit the image generation request — square icon format
    emitImageGenRequest(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        mode: "txt2img",
        prompt: imagePrompt,
        negativePrompt: DEFAULT_NEGATIVE_PROMPT,
        width: RESOLUTION_PRESETS.icon.width,
        height: RESOLUTION_PRESETS.icon.height,
        steps: preset.steps,
        cfgScale: preset.cfgScale,
        quality,
        worldPackId: session.worldPackId,
        entityType: "item",
        entityId: input.itemId,
        imageRole: "icon",
        pixelCleanup: true,
        pixelUpscale: 4,
      },
      "generate_item_art"
    );

    // Notify the session
    emitImageGenStarted(
      ctx.eventBus,
      input.sessionId,
      {
        requestId,
        entityType: "item",
        entityId: input.itemId,
        imageRole: "icon",
        prompt: imagePrompt,
      },
      "generate_item_art"
    );

    return {
      requestId,
      prompt: imagePrompt,
      quality,
      entityType: "item",
      entityId: input.itemId,
      message: `Item art generation started for ${input.name || input.itemId || "item"} (${quality} quality).`,
    };
  },
});
