/**
 * Set Stage Tool (Shared)
 *
 * Drives UI stage transitions from the agent. Emits STAGE_CHANGED events
 * that the frontend StageContext consumes to switch between stage components.
 */

import { z } from "zod";
import { defineSharedTool } from "@rpg-mcp/types";
import { EventTypes, emitStageChanged } from "../events/index.js";

/**
 * Valid stage types (matches frontend StageType)
 */
const StageTypeSchema = z.enum([
  "welcome",
  "narrative",
  "dialogue",
  "media",
  "combat",
  "roll",
]);

/**
 * Input schema for set_stage
 */
export const SetStageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  stage: StageTypeSchema.describe("Target stage type"),
  content: z
    .object({
      // Narrative content
      title: z.string().optional(),
      text: z.string().optional(),
      location: z.string().optional(),
      // Dialogue content
      npcId: z.string().optional(),
      npcName: z.string().optional(),
      portrait: z.string().optional(),
      responses: z.array(z.string()).optional(),
      // Media content
      url: z.string().optional(),
      mediaType: z.enum(["image", "video"]).optional(),
      caption: z.string().optional(),
    })
    .optional()
    .describe("Content for the stage"),
  pushHistory: z
    .boolean()
    .default(true)
    .describe("Whether to push to stage history"),
});

export type SetStageInput = z.infer<typeof SetStageInputSchema>;

/**
 * Output type for set_stage
 */
export interface SetStageOutput {
  message: string;
  stage: string;
  content: Record<string, unknown> | null;
}

/**
 * Build a typed StageContent object from flat content input
 */
function buildStageContent(
  stage: string,
  content?: SetStageInput["content"]
): Record<string, unknown> | null {
  if (!content) return null;

  switch (stage) {
    case "narrative":
      return {
        type: "narrative",
        data: {
          title: content.title,
          text: content.text ?? "",
          location: content.location,
        },
      };
    case "dialogue":
      return {
        type: "dialogue",
        data: {
          npcId: content.npcId ?? "",
          npcName: content.npcName ?? "",
          portrait: content.portrait,
          text: content.text ?? "",
          responses: content.responses,
        },
      };
    case "media":
      return {
        type: "media",
        data: {
          url: content.url ?? "",
          mediaType: content.mediaType ?? "image",
          caption: content.caption,
        },
      };
    case "combat":
      return {
        type: "combat",
        data: content.title ? { title: content.title } : undefined,
      };
    case "roll":
      // Roll content is typically set by the dice system, not directly
      return null;
    case "welcome":
      return {
        type: "welcome",
        data: content.title
          ? { title: content.title, subtitle: content.text }
          : undefined,
      };
    default:
      return null;
  }
}

/**
 * Set stage tool definition
 */
export const setStageTool = defineSharedTool({
  name: "set_stage",
  description:
    "Switch the UI to a different stage type. Use this to drive visual transitions: " +
    "narrative for scene descriptions, dialogue for NPC conversations, media for images, " +
    "combat for battle screens, roll for dice outcomes, welcome for title screens. " +
    "Always emit a stage change BEFORE narrating in chat.",
  inputSchema: SetStageInputSchema,
  emits: [EventTypes.STAGE_CHANGED],

  handler: async (input, ctx): Promise<SetStageOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    // Build typed content for the frontend
    const stageContent = buildStageContent(input.stage, input.content);

    // Emit STAGE_CHANGED event for frontend consumption
    emitStageChanged(
      ctx.eventBus,
      input.sessionId,
      {
        stage: input.stage,
        content: stageContent,
        pushHistory: input.pushHistory,
      },
      "set_stage"
    );

    return {
      message: `Stage set to '${input.stage}'${stageContent ? " with content" : ""}`,
      stage: input.stage,
      content: stageContent,
    };
  },
});
