/**
 * Show Picture Tool (Shared)
 *
 * The GM's way to put a picture on screen partway through a turn — a new
 * character, creature or important object (#1291). The tool only records
 * the GM's choice: the frame turn executor generates the art, commits it
 * as an `image` beat, and enforces the one-picture-per-turn limit. The
 * prose never waits on the picture, and a picture that fails to generate
 * is never an error.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";

export const ShowPictureKindSchema = z.enum(["character", "creature", "object"]);
export type ShowPictureKind = z.infer<typeof ShowPictureKindSchema>;

export const ShowPictureInputSchema = z
  .object({
    // Every frame-turn dispatch stamps the turn's session id onto the input
    // (guarded-tool-dispatch.ts), so a strict schema has to name it.
    sessionId: z.string().optional().describe("Session ID"),
    subject: z
      .string()
      .min(1)
      .max(120)
      .describe(
        "What to picture, in a short visual phrase (e.g. 'the harbormaster, a scarred old woman in an oilskin coat')"
      ),
    kind: ShowPictureKindSchema.describe(
      "What the subject is: a character (person or NPC), a creature, or an object"
    ),
  })
  .strict();

export type ShowPictureInput = z.infer<typeof ShowPictureInputSchema>;

export interface ShowPictureOutput {
  accepted: true;
  subject: string;
  kind: ShowPictureKind;
}

export const showPictureTool = defineSharedTool({
  name: "show_picture",
  description:
    "Show the player a picture partway through this turn. Use it at most once per turn, " +
    "and only when something new and important enters the scene: a character the party " +
    "meets for the first time, a creature they face, or an object that matters to the " +
    "story. Never use it for the location — the scene image already shows where the " +
    "party is — and never for something already pictured. Keep narrating; the picture " +
    "appears when it is ready and never holds the story back.",
  inputSchema: ShowPictureInputSchema,
  handler: async (input): Promise<ShowPictureOutput> => ({
    accepted: true,
    subject: input.subject,
    kind: input.kind,
  }),
});
