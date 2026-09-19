/**
 * Heal Character Tool (Shared)
 *
 * Restore HP to a character. Capped at the character's max HP.
 *
 * One of four intent-named character-state tools that replaced the
 * kitchen-sink `update_character`. The split makes the AI's job
 * easier: the tool name encodes the verb, and the input shape is the
 * minimum the verb requires (a character + an amount). See
 * docs/audits/chat-flow-audit.md §3 + §5 P1.2.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { EventTypes } from "../events/channels.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";

export const HealCharacterInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character to heal"),
  amount: z.coerce
    .number()
    .int()
    .nonnegative()
    .describe("Amount of HP (Health) to restore. Capped at the character's max HP."),
  wounds: z.coerce
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Wounds to treat, in worlds with Health and Wounds (never below 0)"),
  reason: z.string().optional().describe("Optional narrative reason (e.g. 'rest', 'spell')"),
});

export type HealCharacterInput = z.infer<typeof HealCharacterInputSchema>;

export interface HealCharacterOutput {
  character: string;
  amountRequested: number;
  amountHealed: number;
  hp: { previous: number; current: number; max: number };
  /** Wounds before and after, when any were treated */
  wounds?: { previous: number; current: number; max: number };
}

export const healCharacterTool = defineSharedTool({
  name: "heal_character",
  description:
    "Restore HP to a character. Capped at max HP. Use for any HP recovery (rest, spell, potion narration, GM fiat). In worlds with Health and Wounds, `wounds` treats Wounds (e.g. medical care).",
  inputSchema: HealCharacterInputSchema,
  emits: [EventTypes.CHARACTER_UPDATED],

  handler: async (input, ctx): Promise<HealCharacterOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }
    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    if (input.amount <= 0 && !input.wounds) {
      throw new Error("Give an amount of HP to restore, a number of wounds to treat, or both.");
    }

    const previous = character.hp.current;
    character.hp.current = Math.min(character.hp.max, previous + input.amount);
    const amountHealed = character.hp.current - previous;

    let wounds: HealCharacterOutput["wounds"];
    if (input.wounds && character.wounds) {
      const before = character.wounds.current;
      character.wounds.current = Math.max(0, before - input.wounds);
      wounds = { previous: before, current: character.wounds.current, max: character.wounds.max };
    }

    await ctx.sessions.save(session);

    if (amountHealed > 0 || (wounds && wounds.current < wounds.previous)) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        character,
        session,
        {
          hpDelta: amountHealed,
          reason: input.reason ?? null,
          ...(wounds ? { woundsTreated: wounds.previous - wounds.current } : {}),
        },
        "heal_character"
      );
    }

    return {
      character: character.name,
      amountRequested: input.amount,
      amountHealed,
      hp: { previous, current: character.hp.current, max: character.hp.max },
      ...(wounds ? { wounds } : {}),
    };
  },
});
