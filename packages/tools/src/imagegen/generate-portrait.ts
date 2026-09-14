/**
 * Generate Portrait Tool (Shared)
 *
 * Agent-callable tool that triggers NPC/character portrait generation
 * via the SDXL pipeline. Builds a portrait prompt from NPC data and
 * world aesthetic, then emits an IMAGEGEN_REQUEST event.
 */

import { resolveWorldImage } from "@mythxengine/worlds";
import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool, type Character, type NPC } from "@mythxengine/types";
import { requireSkill } from "../skills/load-skill.js";
import { RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";
import { generateAndSave } from "./pixelgen-client.js";
import {
  compileImagePrompt,
  getImageNegativePrompt,
  extractVisualDescription,
} from "./prompt-loader.js";

/**
 * Input schema for generate_portrait
 */
export const GeneratePortraitInputSchema = z
  .object({
    sessionId: z.string().describe("Session ID"),
    npcId: z
      .string()
      .optional()
      .describe("NPC ID from world pack (uses NPC description for prompt)"),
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
  })
  // Mutually exclusive: passing both meant the prompt path used `npcId`
  // (and runtime-NPC routing) while `entityType`/`entityId` flipped to
  // character, leaving the response misreporting which entity got the
  // image. Reject the combo at the boundary instead of carrying the
  // ambiguity into the handler.
  .superRefine((value, ctx) => {
    if (value.npcId && value.characterId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["characterId"],
        message: "Provide either npcId or characterId, not both.",
      });
    }
  });

export type GeneratePortraitInput = z.infer<typeof GeneratePortraitInputSchema>;

/**
 * Output type for generate_portrait
 */
export interface GeneratePortraitOutput {
  requestId: string;
  prompt: string;
  quality: string;
  entityType: "npc" | "character";
  entityId?: string;
  entityName?: string;
  message: string;
  imageUrl?: string;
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

  // Gate: image-generation skill required. The skill body documents
  // portrait prompt construction (upper-body framing, visual keywords
  // over narrative lore) and the add_npc → generate_portrait →
  // showDialogue contract for fabricated NPCs. Calling without
  // loading it leads to scene-shaped prompts that SDXL renders as
  // wide shots instead of portraits.
  gate: requireSkill("image-generation"),

  handler: async (input, ctx): Promise<GeneratePortraitOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const entityType: "npc" | "character" = input.characterId ? "character" : "npc";
    const entityId = input.characterId ?? input.npcId;

    // Runtime NPCs (registered via `add_npc`) live on `session.npcs`
    // rather than the world pack. We must NOT save their portraits to
    // world media — that pollutes the pack. Instead we route to session
    // media and write the URL back onto the runtime record so dialogue
    // lookups can find it.
    const runtimeNpc =
      input.npcId &&
      ((session.npcs as Record<string, NPC> | undefined)?.[input.npcId]?.runtime ?? false)
        ? (session.npcs as Record<string, NPC>)[input.npcId]
        : null;
    const sessionCharacter = input.characterId
      ? (session.characters as Record<string, Character> | undefined)?.[input.characterId]
      : undefined;
    const worldPackId = session.worldPackId;
    const worldPack = worldPackId ? await ctx.worldPacks.get(worldPackId) : null;
    const compiledNpc = input.npcId
      ? (
          worldPack as {
            npcs?: Record<
              string,
              {
                name: string;
                description: string;
                visualDescription?: string;
                narrativeRole: string;
                images?: unknown;
              }
            >;
          } | null
        )?.npcs?.[input.npcId]
      : undefined;
    const legacyNpc = input.npcId ? getNPC(session, input.npcId) : null;
    const isWorldNpc = Boolean(input.npcId && compiledNpc && !runtimeNpc);

    // Resolve display name once — used by every return path so the
    // server-display card has a label without needing the agent to
    // remember a follow-up `showPortrait` call.
    const entityName = input.npcId
      ? (runtimeNpc?.name ?? compiledNpc?.name ?? legacyNpc?.name ?? input.name)
      : (sessionCharacter?.name ?? input.name);

    // Session-owned actors use the session manifest as their canonical
    // cache. Including the session ID in both lookup and URL keeps
    // identical actor IDs isolated across sessions.
    const inlinePortrait = runtimeNpc?.images?.portrait ?? sessionCharacter?.images?.portrait;
    if (!isWorldNpc && entityId) {
      let cached: Array<{ id: string; filename: string; role?: string }> = [];
      if (ctx.sessionMedia?.listByEntity) {
        try {
          cached = await ctx.sessionMedia.listByEntity(input.sessionId, entityType, entityId);
        } catch {
          // An inline session snapshot remains a valid fallback when its
          // media manifest is temporarily unavailable or malformed.
        }
      }
      const portrait = [...cached]
        .reverse()
        .find((entry) => !entry.role || entry.role === "portrait");
      const imageUrl = portrait
        ? `/api/media/${input.sessionId}/${portrait.filename}`
        : inlinePortrait?.url;
      if (imageUrl) {
        return {
          requestId: randomUUID(),
          prompt: "(cached)",
          quality: "lightning",
          entityType,
          entityId,
          entityName,
          message: `Portrait already cached for session actor.`,
          imageUrl,
        };
      }
    }

    // Only an NPC present in the compiled pack can use world media.
    if (isWorldNpc && worldPackId && input.npcId) {
      const cached = ctx.worldMedia
        ? await ctx.worldMedia.listByEntity(worldPackId, "npc", input.npcId)
        : [];
      const match = resolveWorldImage({
        worldId: worldPackId,
        media: cached,
        images: compiledNpc?.images,
        role: "portrait",
      });
      if (match) {
        return {
          requestId: randomUUID(),
          prompt: "(cached)",
          quality: "lightning",
          entityType,
          entityId,
          entityName,
          message: `Image already cached.`,
          imageUrl: match.image.url,
        };
      }
    }

    // Load world aesthetic for style coherence
    let worldVisualStyle: string | undefined;
    let worldTone: string | undefined;
    if (worldPackId) {
      const aesthetic = (
        worldPack as { meta?: { aesthetic?: { visualStyle?: string; tone?: string } } } | null
      )?.meta?.aesthetic;
      worldVisualStyle = aesthetic?.visualStyle;
      worldTone = aesthetic?.tone;
    }

    // Build prompt
    let imagePrompt: string;

    if (input.prompt) {
      imagePrompt = input.prompt;
    } else {
      // Determine name and description from NPC data, character data, or input
      let name = input.name || "mysterious figure";
      let description = input.description;
      let role: string | undefined;

      if (runtimeNpc) {
        name = runtimeNpc.name;
        description = runtimeNpc.description || description;
        role = runtimeNpc.narrativeRole;
      } else if (compiledNpc) {
        name = compiledNpc.name;
        description = compiledNpc.visualDescription || compiledNpc.description;
        role = compiledNpc.narrativeRole;
      } else if (legacyNpc) {
        name = legacyNpc.name;
        description = legacyNpc.description;
        role = legacyNpc.role;
      } else if (sessionCharacter) {
        name = sessionCharacter.name;
      }

      const stylePrefix = resolveStylePrefix(input.style, worldVisualStyle);
      const descParts = [role, extractVisualDescription(description)].filter(Boolean).join(", ");

      imagePrompt = compileImagePrompt("portrait", {
        STYLE_PREFIX: stylePrefix,
        SUBJECT: name,
        DESCRIPTION: descParts,
        TONE_KEYWORDS: worldTone,
      });
    }

    const requestId = randomUUID();
    const quality = input.quality || "lightning";
    const negativePrompt = getImageNegativePrompt("portrait");

    try {
      const result = await generateAndSave(
        {
          prompt: imagePrompt,
          negativePrompt,
          width: RESOLUTION_PRESETS.portrait.width,
          height: RESOLUTION_PRESETS.portrait.height,
          worldPackId: isWorldNpc ? worldPackId || undefined : undefined,
          sessionId: input.sessionId,
          entityType,
          entityId,
          imageRole: "portrait",
          filenamePrefix: "portrait",
        },
        { worldMedia: ctx.worldMedia, sessionMedia: ctx.sessionMedia, imageGen: ctx.imageGen }
      );

      if (runtimeNpc && result.imageUrl) {
        runtimeNpc.images = {
          ...(runtimeNpc.images ?? {}),
          portrait: { url: result.imageUrl, alt: runtimeNpc.name },
        };
        await ctx.sessions.save(session);
      } else if (sessionCharacter && result.imageUrl) {
        sessionCharacter.images = {
          ...(sessionCharacter.images ?? {}),
          portrait: { url: result.imageUrl, alt: sessionCharacter.name },
        };
        await ctx.sessions.save(session);
      }

      ctx.onImageGenerated?.({
        type: "portrait",
        prompt: imagePrompt,
        negativePrompt,
        entityId,
        generationTimeMs: result.generationTimeMs,
        seed: result.seed,
      });

      return {
        requestId,
        prompt: imagePrompt,
        quality,
        entityType,
        entityId,
        entityName,
        message: `Portrait generated for ${entityName || input.npcId || "character"}.`,
        imageUrl: result.imageUrl,
      };
    } catch (err) {
      console.error(
        "[generate_portrait] pixelgen failed:",
        err instanceof Error ? err.message : err
      );
      return {
        requestId,
        prompt: imagePrompt,
        quality,
        entityType,
        entityId,
        entityName,
        message: `Portrait generation failed — continuing without image.`,
      };
    }
  },
});
