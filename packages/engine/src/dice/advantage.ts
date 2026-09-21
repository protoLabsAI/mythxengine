/**
 * Advantage/disadvantage rolling mechanics
 *
 * Implements "best of two / worst of two" on the test die:
 * - Advantage: roll the die twice, keep the better result
 * - Disadvantage: roll the die twice, keep the worse result
 * - "Better" is the higher die for roll-over tests and the lower die for
 *   roll-under tests
 * - Any advantage + any disadvantage = normal roll (they cancel)
 * - Multiple advantages don't stack (still just 1 advantage)
 */

import type { DiceResult, RollAdvantageState, AdvantageInfo, Abilities } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { parseDice } from "./parser.js";
import { abilityTermModifier } from "./roller.js";

/**
 * Calculate the net advantage state from sources
 *
 * D&D 5e rules:
 * - Any number of advantages + any number of disadvantages = normal
 * - Multiple advantages = just advantage (no stacking)
 * - Multiple disadvantages = just disadvantage (no stacking)
 */
export function calculateNetAdvantage(
  advantageSources: string[],
  disadvantageSources: string[]
): RollAdvantageState {
  const hasAdvantage = advantageSources.length > 0;
  const hasDisadvantage = disadvantageSources.length > 0;

  if (hasAdvantage && hasDisadvantage) {
    // They cancel out
    return "normal";
  }

  if (hasAdvantage) {
    return "advantage";
  }

  if (hasDisadvantage) {
    return "disadvantage";
  }

  return "normal";
}

/**
 * Which of two dice is the better result: "higher" for roll-over tests,
 * "lower" for roll-under tests.
 */
export type BetterRoll = "higher" | "lower";

/**
 * Roll one die with advantage or disadvantage: roll it twice and keep the
 * better result (advantage) or the worse one (disadvantage).
 */
function rollDieWithAdvantage(
  sides: number,
  rng: RNG,
  advantageState: RollAdvantageState,
  better: BetterRoll
): { natural: number; advantageInfo?: AdvantageInfo } {
  if (advantageState === "normal") {
    return { natural: rng.nextInt(1, sides) };
  }

  const roll1 = rng.nextInt(1, sides);
  const roll2 = rng.nextInt(1, sides);

  const keepHigher = (advantageState === "advantage") === (better === "higher");
  const selected = keepHigher ? Math.max(roll1, roll2) : Math.min(roll1, roll2);

  return {
    natural: selected,
    advantageInfo: {
      type: advantageState,
      bothRolls: [roll1, roll2],
      selected: keepHigher ? "higher" : "lower",
    },
  };
}

/**
 * Roll a d20 with advantage or disadvantage
 *
 * @param rng - Random number generator
 * @param advantageState - Whether to roll with advantage, disadvantage, or normal
 * @returns Object with the selected roll and advantage info
 */
export function rollD20WithAdvantage(
  rng: RNG,
  advantageState: RollAdvantageState
): { natural: number; advantageInfo?: AdvantageInfo } {
  return rollDieWithAdvantage(20, rng, advantageState, "higher");
}

/**
 * Roll a dice expression with advantage/disadvantage support
 *
 * Advantage/disadvantage applies to single-die expressions of any size
 * (d20, d100, …): roll the die twice and keep the better or worse result.
 * For multi-die expressions (e.g. "2d6"), the advantageState is ignored.
 *
 * @param expression - Dice expression (e.g., "d20", "d100", "2d6+3")
 * @param rng - Random number generator
 * @param advantageState - Whether to roll with advantage, disadvantage, or normal
 * @param abilities - Optional abilities for ability modifiers
 * @param better - Which die is the better result: "higher" (roll-over, the default) or "lower" (roll-under)
 * @returns Dice result with advantage info if applicable
 */
export function rollWithAdvantage(
  expression: string,
  rng: RNG,
  advantageState: RollAdvantageState,
  abilities?: Abilities,
  better: BetterRoll = "higher"
): DiceResult {
  const parsed = parseDice(expression);

  // Advantage/disadvantage only applies to single-die rolls
  const isSingleDie = parsed.count === 1;

  let rolls: number[];
  let natural: number;
  let advantageInfo: AdvantageInfo | undefined;

  if (isSingleDie && advantageState !== "normal") {
    // Roll with advantage/disadvantage
    const result = rollDieWithAdvantage(parsed.sides, rng, advantageState, better);
    natural = result.natural;
    advantageInfo = result.advantageInfo;
    rolls = [natural];
  } else {
    // Normal roll
    rolls = [];
    for (let i = 0; i < parsed.count; i++) {
      rolls.push(rng.nextInt(1, parsed.sides));
    }
    natural = rolls.reduce((sum, roll) => sum + roll, 0);
  }

  // Calculate modifier (including ability if specified)
  const modifier = parsed.modifier + abilityTermModifier(parsed, expression, abilities);

  // Calculate total
  const total = natural + modifier;

  return {
    expression,
    rolls,
    modifier,
    total,
    natural,
    advantage: advantageInfo,
  };
}
