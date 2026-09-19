/**
 * Damage calculation
 */

import type { Weapon, DiceResult } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";
import type { RulesContext } from "../rules/context.js";
import { getDefaultRulesContext, getDamageConfig } from "../rules/context.js";

export interface DamageResult {
  damage: number;
  roll: DiceResult;
  rawDamage: number;
  armorReduction: number;
  /** Damage reduction taken off first */
  damageReduction: number;
  /** The hit destroyed the armor (worlds with `damage.armorBreaks`) */
  armorDestroyed: boolean;
}

export interface DamageOptions {
  /** The defender's damage reduction, taken off every hit first */
  damageReduction?: number;
  /** The weapon ignores and destroys armor */
  antiArmor?: boolean;
}

/**
 * Calculate damage from an attack
 *
 * Default: Damage = weapon die + ability mod - armor (minimum 0)
 * Respects rules context for addAbility, subtractArmor, minimumDamage
 */
export function calculateDamage(
  weapon: Weapon,
  abilityMod: number,
  armor: number,
  rng: RNG,
  rules: RulesContext = getDefaultRulesContext(),
  options: DamageOptions = {}
): DamageResult {
  const damageConfig = getDamageConfig(rules);

  // Roll weapon damage
  const roll = rollDice(weapon.damage, rng);

  // Raw damage = roll + ability mod (if configured)
  const abilityBonus = damageConfig.addAbility ? abilityMod : 0;
  const rawDamage = roll.total + abilityBonus;

  // Damage reduction always comes off first, even through anti-armor or
  // broken armor
  const damageReduction = Math.min(Math.max(0, options.damageReduction ?? 0), rawDamage);
  const afterReduction = rawDamage - damageReduction;

  if (damageConfig.armorBreaks) {
    // Armor is a threshold: anti-armor ignores and destroys it; a hit below
    // it is ignored entirely; a hit at or above it destroys it and the rest
    // of the damage goes through.
    if (options.antiArmor) {
      return {
        damage: afterReduction,
        roll,
        rawDamage,
        armorReduction: 0,
        damageReduction,
        armorDestroyed: armor > 0,
      };
    }
    if (afterReduction < armor) {
      return {
        damage: 0,
        roll,
        rawDamage,
        armorReduction: afterReduction,
        damageReduction,
        armorDestroyed: false,
      };
    }
    return {
      damage: Math.max(damageConfig.minimumDamage, afterReduction - armor),
      roll,
      rawDamage,
      armorReduction: armor,
      damageReduction,
      armorDestroyed: armor > 0,
    };
  }

  // Apply armor reduction (if configured)
  let damage = afterReduction;
  let armorReduction = 0;
  if (damageConfig.subtractArmor) {
    armorReduction = Math.min(armor, afterReduction);
    damage = afterReduction - armorReduction;
  }

  // Apply minimum damage
  damage = Math.max(damageConfig.minimumDamage, damage);

  return {
    damage,
    roll,
    rawDamage,
    armorReduction,
    damageReduction,
    armorDestroyed: false,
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
