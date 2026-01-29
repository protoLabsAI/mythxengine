/**
 * Damage calculation
 */

import type { Weapon, DiceResult } from "@rpg-mcp/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";

export interface DamageResult {
  damage: number;
  roll: DiceResult;
  rawDamage: number;
  armorReduction: number;
}

/**
 * Calculate damage from an attack
 *
 * Damage = weapon die + ability mod - armor (minimum 0)
 */
export function calculateDamage(
  weapon: Weapon,
  abilityMod: number,
  armor: number,
  rng: RNG
): DamageResult {
  // Roll weapon damage
  const roll = rollDice(weapon.damage, rng);

  // Raw damage = roll + ability mod
  const rawDamage = roll.total + abilityMod;

  // Apply armor reduction (minimum 0 damage)
  const armorReduction = Math.min(armor, rawDamage);
  const damage = Math.max(0, rawDamage - armor);

  return {
    damage,
    roll,
    rawDamage,
    armorReduction,
  };
}

/**
 * Calculate healing amount
 */
export function calculateHealing(
  expression: string,
  rng: RNG,
  maxHp: number,
  currentHp: number
): { healing: number; roll: DiceResult } {
  const roll = rollDice(expression, rng);
  const potential = roll.total;
  const healing = Math.min(potential, maxHp - currentHp);

  return { healing, roll };
}
