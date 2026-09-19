/**
 * Adjust Stress Tool (Shared)
 *
 * The GM's stress lever outside a roll: add or relieve stress ("gain 1d10
 * stress"), and raise or lower a character's minimum stress, which in the
 * penalty model rises over a campaign (#784).
 */

import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import {
  changeStress,
  changeStressMinimum,
  createRNG,
  ensureStressTracker,
  parseDice,
  rollDice,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";
import { EventTypes } from "../events/channels.js";
import { emitStressChanged } from "../events/emitters.js";
import { emitCharacterUpdatedFor } from "../events/character-state.js";
import { gainStress } from "./penalty.js";

/**
 * Input schema for adjust_stress
 */
export const AdjustStressInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character whose stress changes"),
  amount: z
    .union([z.number().int(), z.string().min(1)])
    .optional()
    .describe(
      'Stress to add (negative relieves it): a whole number, or dice to roll such as "1d10" or "-1d6". Relief never goes below the character\'s minimum.'
    ),
  minimum: z.coerce
    .number()
    .int()
    .optional()
    .describe(
      "Change to the character's minimum stress, e.g. 1 to raise it by one. Stress below the new minimum rises to it."
    ),
  ability: z
    .string()
    .optional()
    .describe(
      'Where stress past the max goes, in worlds whose stressConfig.overflow is "reduce_ability": the most relevant ability. Without it, overflow is reported for you to apply.'
    ),
  reason: z.string().min(1).describe("What caused the change, for the log"),
});

export type AdjustStressInput = z.infer<typeof AdjustStressInputSchema>;

/**
 * Output type for adjust_stress
 */
export interface AdjustStressOutput {
  characterId: string;
  characterName: string;
  reason: string;
  /** The dice rolled for `amount`, when it was an expression */
  rolled?: { expression: string; total: number };
  stress: {
    previous: number;
    current: number;
    max: number;
    minimum: number;
  };
  /** Stress that would have gone past the max */
  overflow: number;
  /** The ability the overflow came off */
  abilityReduced?: { ability: string; by: number; value: number };
  hint: string;
}

/**
 * The stress change `amount` asks for: a number, a numeric string ("3",
 * "-2"), or dice ("1d10", "-1d6") rolled on `rng`. Throws before anything
 * changes on an expression it can't roll, including one that names an
 * ability (there is no roller's score to add here).
 */
function resolveAmount(
  amount: number | string,
  rng: RNG
): { value: number; rolled?: { expression: string; total: number } } {
  if (typeof amount === "number") return { value: amount };
  const text = amount.trim();
  if (/^[+-]?\d+$/.test(text)) return { value: Number(text) };
  const sign = text.startsWith("-") ? -1 : 1;
  const expression = text.replace(/^[+-]\s*/, "");
  if (parseDice(expression).ability) {
    throw new Error(
      `"${amount}" names an ability, which adjust_stress can't roll: give a number or plain dice.`
    );
  }
  const total = rollDice(expression, rng).total;
  return { value: sign * total, rolled: { expression: amount, total: sign * total } };
}

/**
 * Adjust stress tool definition
 */
export const adjustStressTool = defineSharedTool({
  name: "adjust_stress",
  description:
    "Change a character's stress outside a roll: add it (a number or dice, e.g. \"1d10\"), relieve it (never below the character's minimum), or raise or lower the minimum. Use it when the fiction or a table says to gain stress or change minimum stress; a failed roll_test already adds stress in worlds where stress is a penalty.",
  inputSchema: AdjustStressInputSchema,
  emits: [EventTypes.STRESS_CHANGED, EventTypes.CHARACTER_UPDATED],

  // Only worlds where stress is a penalty: in the currency model stress
  // past the max is trauma, which push/resist/flashback handle
  gate: async (input, ctx) => {
    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      return { allow: false, reason: `Session not found: ${input.sessionId}.` };
    }
    const rules = (await ctx.getRules(session)) as RulesContext;
    if (rules.rules.mechanics.stressConfig.model !== "penalty") {
      return {
        allow: false,
        reason:
          'adjust_stress is for worlds where stress is a penalty (stressConfig.model "penalty"). In this world stress changes through push, resist, flashback and rest.',
      };
    }
    return { allow: true };
  },

  handler: async (input, ctx): Promise<AdjustStressOutput> => {
    if (input.amount === undefined && input.minimum === undefined) {
      throw new Error("Give an amount of stress, a change to the minimum, or both.");
    }

    const session = await ctx.sessions.get(input.sessionId);
    if (!session) {
      throw new Error(`Session not found: ${input.sessionId}`);
    }
    const character = session.characters[input.characterId];
    if (!character) {
      throw new Error(`Character not found: ${input.characterId}`);
    }

    const rules = (await ctx.getRules(session)) as RulesContext;
    if (input.ability !== undefined && !rules.rules.abilityMap.has(input.ability)) {
      const known = rules.rules.abilities.map((a) => a.id).join(", ");
      throw new Error(`Unknown ability "${input.ability}". This world's abilities are: ${known}.`);
    }

    // Anything that can fail (the dice) runs before any state changes
    const rng = createRNG(session.rng);
    const { value: amount, rolled } =
      input.amount === undefined
        ? { value: 0, rolled: undefined }
        : resolveAmount(input.amount, rng);
    session.rng = rng.getState();

    const tracker = ensureStressTracker(character, rules.rules.mechanics.stressConfig);
    character.stress = tracker;
    const previous = tracker.current;
    const previousMinimum = tracker.minimum ?? 0;

    // The minimum first, so a relief in the same call stops at the new one
    if (input.minimum !== undefined) {
      const change = changeStressMinimum(tracker, input.minimum);
      tracker.minimum = change.minimum;
      tracker.current = change.current;
    }

    let overflow = 0;
    let abilityReduced: AdjustStressOutput["abilityReduced"];
    if (amount > 0) {
      const gain = gainStress(character, amount, rules, input.ability);
      overflow = gain.overflow;
      abilityReduced = gain.abilityReduced;
    } else if (amount < 0) {
      tracker.current = changeStress(tracker, amount).current;
    }

    await ctx.sessions.save(session);

    const minimum = tracker.minimum ?? 0;
    if (tracker.current !== previous || minimum !== previousMinimum) {
      emitStressChanged(
        ctx.eventBus,
        input.sessionId,
        {
          characterId: character.id,
          characterName: character.name,
          previousStress: previous,
          newStress: tracker.current,
          maxStress: tracker.max,
          reason: "adjusted",
        },
        "adjust_stress"
      );
    }
    if (abilityReduced) {
      emitCharacterUpdatedFor(
        ctx.eventBus,
        input.sessionId,
        character,
        session,
        { abilityReduced, reason: input.reason },
        "adjust_stress"
      );
    }

    let hint = `${character.name}: stress ${tracker.current} (minimum ${minimum}, max ${tracker.max}).`;
    if (abilityReduced) {
      hint += ` ${overflow} stress past the max came off ${abilityReduced.ability} (now ${abilityReduced.value}).`;
    } else if (overflow > 0 && rules.rules.mechanics.stressConfig.overflow === "reduce_ability") {
      hint += input.ability
        ? ` ${overflow} stress went past the max; ${character.name}'s ${input.ability} couldn't go lower, so it was dropped.`
        : ` ${overflow} stress went past the max: take it off the most relevant ability (pass \`ability\` to have it applied).`;
    } else if (overflow > 0) {
      hint += ` ${overflow} stress past the max was dropped.`;
    }

    return {
      characterId: character.id,
      characterName: character.name,
      reason: input.reason,
      ...(rolled ? { rolled } : {}),
      stress: { previous, current: tracker.current, max: tracker.max, minimum },
      overflow,
      ...(abilityReduced ? { abilityReduced } : {}),
      hint,
    };
  },
});
