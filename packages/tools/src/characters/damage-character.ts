/**
 * Damage Character Tool (Shared)
 *
 * Deal damage to a character outside of combat resolution. Floors at
 * 0 HP and reports defeat.
 *
 * Distinct from `apply_damage` (combat-focused, takes a combatant id
 * which can resolve to either a character or an enemy). This tool is
 * the player-character-only entrypoint for narrative damage —
 * environmental effects, traps, GM fiat — and is part of the
 * intent-named character-state tools that replaced `update_character`.
 *
 * See docs/audits/chat-flow-audit.md §3 + §5 P1.2.
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { createRNG, type RulesContext } from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";
import { requireSkill } from "../skills/load-skill.js";
import { sufferDamage, type WoundTaken } from "../health/suffer-damage.js";

export const DamageCharacterInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character to damage"),
  amount: z.coerce
    .number()
    .int()
    .nonnegative()
    .describe(
      "Damage to deal. HP stops at 0; in worlds with Health and Wounds, reaching 0 Health deals a Wound."
    ),
  reason: z.string().optional().describe("Optional narrative reason (e.g. 'trap', 'falling')"),
  wounds: z.coerce
    .number()
    .int()
    .nonnegative()
    .optional()
    .describe("Wounds dealt directly, skipping Health (worlds with Health and Wounds)"),
  damageType: z
    .string()
    .optional()
    .describe(
      "Kind of damage: picks the wound table in worlds with Health and Wounds (the world's default otherwise)"
    ),
});

export type DamageCharacterInput = z.infer<typeof DamageCharacterInputSchema>;

export interface DamageCharacterOutput {
  character: string;
  amount: number;
  hp: { previous: number; current: number; max: number };
  /** Wounds before and after (worlds with Health and Wounds) */
  wounds?: { previous: number; current: number; max: number };
  /** Each Wound taken and its wound-table roll */
  woundsTaken?: WoundTaken[];
  /** A death save is due */
  deathSaveRequired?: boolean;
  /** The world's death-save custom test (roll it with roll_custom_test) */
  deathSaveTestId?: string;
  defeated: boolean;
}

export const damageCharacterTool = defineSharedTool({
  name: "damage_character",
  description:
    "Deal damage to a character (narrative/environmental, not from combat resolution). Floors HP at 0 and reports defeat; in worlds with Health and Wounds, reaching 0 Health deals a Wound (rolled on the wound table) and `wounds` deals Wounds directly. For combat attacks, use `attack`. For combat-target damage, use `apply_damage`.",
  inputSchema: DamageCharacterInputSchema,
  emits: [EventTypes.CHARACTER_UPDATED],

  // Gate: combat-runner skill required. Was the bypass route the
  // model reached for instead of `start_combat → attack` — applying
  // HP damage IS combat resolution whether or not the encounter is
  // formally open. The skill body covers both combat (use `attack`)
  // and non-combat (trap/fall/poison/GM fiat) damage paths so loading
  // it gives the model the right tool for each case.
  gate: requireSkill("combat-runner"),

  handler: async (input, ctx): Promise<DamageCharacterOutput> => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }
    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    if (input.amount <= 0 && !input.wounds) {
      throw new Error("Give an amount of damage, a number of wounds, or both.");
    }

    const rules = (await ctx.getRules(session)) as RulesContext;
    const rng = createRNG(session.rng);
    const previous = character.hp.current;
    const harm = sufferDamage(character, input.amount, rules, rng, {
      damageType: input.damageType,
      wounds: input.wounds,
    });
    const damageDealt = harm.damageTaken;
    session.rng = rng.getState();

    await ctx.sessions.save(session);

    if (damageDealt > 0 || harm.woundsTaken?.length) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        character,
        session,
        {
          hpDelta: -damageDealt,
          reason: input.reason ?? null,
          ...(harm.woundsTaken?.length ? { woundsGained: harm.woundsTaken.length } : {}),
        },
        "damage_character"
      );
    }

    return {
      character: character.name,
      amount: damageDealt,
      hp: { previous, current: character.hp.current, max: character.hp.max },
      ...(harm.wounds ? { wounds: harm.wounds } : {}),
      ...(harm.woundsTaken?.length ? { woundsTaken: harm.woundsTaken } : {}),
      ...(harm.deathSaveRequired ? { deathSaveRequired: true } : {}),
      ...(harm.deathSaveTestId ? { deathSaveTestId: harm.deathSaveTestId } : {}),
      defeated: harm.defeated,
    };
  },
});
