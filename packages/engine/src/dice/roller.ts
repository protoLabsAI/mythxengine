/**
 * Dice roller
 */

import type { DiceResult, Abilities, ParsedDice } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { parseDice } from "./parser.js";

/**
 * The score a dice expression's ability modifier names: an exact id match,
 * else a case-insensitive one ("d20+str"). An ability the roller doesn't
 * have is an error rather than a silent NaN.
 */
export function lookupAbilityModifier(abilities: Abilities, name: string): number {
  if (Object.hasOwn(abilities, name)) {
    return abilities[name];
  }
  const key = Object.keys(abilities).find((k) => k.toLowerCase() === name.toLowerCase());
  if (key === undefined) {
    throw new Error(`Unknown ability "${name}" in dice expression`);
  }
  return abilities[key];
}

/**
 * The modifier an expression's ability term contributes (signed). An
 * expression that names an ability can only be rolled with the roller's
 * abilities: without them it is an error, not a silent 0.
 */
export function abilityTermModifier(
  parsed: ParsedDice,
  expression: string,
  abilities?: Abilities
): number {
  if (!parsed.ability) return 0;
  if (!abilities) {
    throw new Error(
      `Dice expression "${expression}" names an ability (${parsed.ability}) but no abilities were given to roll it with`
    );
  }
  return (parsed.abilitySign ?? 1) * lookupAbilityModifier(abilities, parsed.ability);
}

/**
 * Roll a dice expression
 *
 * @param expression - Dice expression (e.g., "2d6+3")
 * @param rng - Random number generator
 * @param abilities - Optional abilities for ability modifiers
 * @returns Dice result with all roll details
 */
export function rollDice(expression: string, rng: RNG, abilities?: Abilities): DiceResult {
  const parsed = parseDice(expression);

  // Roll each die
  const rolls: number[] = [];
  for (let i = 0; i < parsed.count; i++) {
    rolls.push(rng.nextInt(1, parsed.sides));
  }

  // Calculate natural total (sum of dice)
  const natural = rolls.reduce((sum, roll) => sum + roll, 0);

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
  };
}

/**
 * Roll a simple die (e.g., d20, d6)
 */
export function rollDie(sides: number, rng: RNG): number {
  return rng.nextInt(1, sides);
}

/**
 * Roll multiple dice and sum
 */
export function rollNd(count: number, sides: number, rng: RNG): number {
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += rng.nextInt(1, sides);
  }
  return total;
}
