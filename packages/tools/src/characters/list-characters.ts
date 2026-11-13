/**
 * List Characters Tool (Shared)
 *
 * List all characters in a session.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { capList } from "../shared/result-caps.js";

/**
 * Input schema for list_characters
 */
export const ListCharactersInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
});

export type ListCharactersInput = z.infer<typeof ListCharactersInputSchema>;

/**
 * Most characters listed in one call. The result is re-sent on every
 * later step of a frame turn, so the list is capped; per-character
 * detail is a `get_character` call away.
 */
export const MAX_LISTED_CHARACTERS = 20;

/**
 * Character summary in list output
 */
export interface CharacterSummary {
  id: string;
  name: string;
  hp: { current: number; max: number };
  conditions: string[];
}

/**
 * Output type for list_characters
 */
export interface ListCharactersOutput {
  sessionId: string;
  count: number;
  characters: CharacterSummary[];
  /** How many characters were dropped past the display cap. */
  omittedCount: number;
  /** Where to get the detail this summary drops. */
  detail: string;
}

/**
 * List characters tool definition
 */
export const listCharactersTool = defineSharedTool({
  name: "list_characters",
  description: "List all characters in a session",
  inputSchema: ListCharactersInputSchema,

  handler: async (input, ctx): Promise<ListCharactersOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }

    const all = Object.values(session.characters);
    const { items: shown, omittedCount } = capList(all, MAX_LISTED_CHARACTERS);

    const characters: CharacterSummary[] = shown.map((c) => ({
      id: c.id,
      name: c.name,
      hp: c.hp,
      conditions: c.conditions.map((cond) => cond.name),
    }));

    return {
      sessionId: input.sessionId,
      count: all.length,
      characters,
      omittedCount,
      detail: "Full detail for one character: get_character with its id.",
    };
  },
});
