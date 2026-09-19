/**
 * Stress as a penalty (stressConfig.model "penalty", #784): adding stress
 * to a character and applying what goes past the max by the world's rule.
 */

import { isRollableStressAmount, type Character } from "@mythxengine/types";
import {
  changeStress,
  ensureStressTracker,
  rollDice,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";

/**
 * What a stress gain did to a character
 */
export interface StressGain {
  previous: number;
  current: number;
  max: number;
  minimum: number;
  /** How much stress was actually added (less than asked at the max) */
  gained: number;
  /** Stress that would have gone past the max */
  overflow: number;
  /** The ability the overflow came off (stressConfig.overflow "reduce_ability") */
  abilityReduced?: { ability: string; by: number; value: number };
}

/**
 * Add stress to a character, creating its tracker from the world's
 * stressConfig if it has none. Stress past the max follows
 * `stressConfig.overflow`: "cap" drops it; "reduce_ability" takes it off
 * `testedAbility`, never below that ability's minimum. Mutates the
 * character; the caller saves the session.
 *
 * @param testedAbility - The ability the failed roll tested. Without one,
 *   overflow is reported but not applied.
 */
export function gainStress(
  character: Character,
  amount: number,
  rules: RulesContext,
  testedAbility?: string
): StressGain {
  const config = rules.rules.mechanics.stressConfig;
  const tracker = ensureStressTracker(character, config);
  character.stress = tracker;
  const change = changeStress(tracker, amount);
  tracker.current = change.current;

  const gain: StressGain = {
    previous: change.previous,
    current: change.current,
    max: tracker.max,
    minimum: tracker.minimum ?? 0,
    gained: change.current - change.previous,
    overflow: change.overflow,
  };

  if (change.overflow > 0 && config.overflow === "reduce_ability" && testedAbility) {
    const definition = rules.rules.abilityMap.get(testedAbility);
    const score = character.abilities[testedAbility];
    // An ability already at its minimum takes nothing: the overflow is dropped
    if (definition && score !== undefined && score > definition.minValue) {
      const value = Math.max(definition.minValue, score - change.overflow);
      character.abilities[testedAbility] = value;
      gain.abilityReduced = { ability: testedAbility, by: score - value, value };
    }
  }

  return gain;
}

/**
 * A short note for a roll summary, e.g. "+1 stress", "SAN -1 from stress
 * past the max" or "stress at max"
 */
export function describeStressGain(gain: StressGain): string {
  const parts: string[] = [];
  if (gain.gained > 0) parts.push(`+${gain.gained} stress`);
  if (gain.abilityReduced) {
    parts.push(
      `${gain.abilityReduced.ability} -${gain.abilityReduced.by} from stress past the max`
    );
  } else if (gain.overflow > 0) {
    parts.push("stress at max");
  }
  return parts.join(", ");
}

/**
 * The stress change an amount asks for: a number, a numeric string ("3",
 * "-2"), or dice ("1d10", "-1d6") rolled on `rng`. Throws on an expression
 * it can't roll, including one that names an ability (there is no
 * roller's score to add), so callers resolve it before changing anything.
 */
export function resolveStressAmount(
  amount: number | string,
  rng: RNG
): { value: number; rolled?: { expression: string; total: number } } {
  if (!isRollableStressAmount(amount)) {
    throw new Error(
      `"${amount}" is not a stress amount: give a whole number or plain dice like "1d10" or "-1d6" (no ability terms).`
    );
  }
  if (typeof amount === "number") return { value: amount };
  const text = amount.trim();
  if (/^[+-]?\d+$/.test(text)) return { value: Number(text) };
  // A leading minus relieves the whole roll
  const sign = text.startsWith("-") ? -1 : 1;
  const expression = text.replace(/^[+-]/, "");
  const total = rollDice(expression, rng).total;
  return { value: sign * total, rolled: { expression: amount, total: sign * total } };
}
