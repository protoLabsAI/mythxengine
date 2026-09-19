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
import type { RulesContext } from "@mythxengine/engine";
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
    const health = ((await ctx.getRules(session)) as RulesContext).rules.mechanics.health;
    if (input.wounds && health.model !== "health_wounds") {
      throw new Error('This world has no Wounds (mechanics.health.model is "hp").');
    }

    // Wounds first: a character at max Wounds is down, and gets Health back
    // only once a Wound is treated. Checked before anything changes.
    const track = character.wounds;
    const woundsAfter = track ? Math.max(0, track.current - (input.wounds ?? 0)) : 0;
    if (health.model === "health_wounds" && track && woundsAfter >= track.max && input.amount > 0) {
      throw new Error(
        `${character.name} is at max Wounds: treat a Wound (wounds) before restoring Health.`
      );
    }
    let wounds: HealCharacterOutput["wounds"];
    if (input.wounds && track) {
      wounds = { previous: track.current, current: woundsAfter, max: track.max };
      track.current = woundsAfter;
    }

    const previous = character.hp.current;
    character.hp.current = Math.min(character.hp.max, previous + input.amount);
    const amountHealed = character.hp.current - previous;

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
