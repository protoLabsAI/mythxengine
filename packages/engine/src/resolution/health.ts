/**
 * Health and Wounds (#786)
 *
 * In worlds whose `mechanics.health.model` is "health_wounds", damage
 * comes off Health (stored as `hp`). When Health reaches 0 the target
 * takes a Wound, Health resets to its max and the excess carries over.
 * At max Wounds a death save is due. The default "hp" model is untouched:
 * callers keep flooring HP at 0.
 */

import type { HealthConfig, WoundTableEntry, WoundTrack } from "@mythxengine/types";
import { BASE_HEALTH } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";

/** Anything with Health and, possibly, Wounds */
export interface HealthTarget {
  hp: { current: number; max: number };
  wounds?: WoundTrack;
}

/**
 * The target's Wounds, or a fresh track from the world's `maxWounds`.
 * Doesn't attach it: the caller stores it.
 */
export function ensureWoundTrack(target: HealthTarget, config?: Partial<HealthConfig>): WoundTrack {
  return target.wounds ?? { current: 0, max: { ...BASE_HEALTH, ...config }.maxWounds };
}

/**
 * What damage did under the Health and Wounds model
 */
export interface HealthDamage {
  health: { previous: number; current: number; max: number };
  wounds: { previous: number; current: number; max: number };
  woundsGained: number;
  /** The target has taken its max Wounds: a death save is due */
  atMaxWounds: boolean;
  /** Damage that landed (less than `amount` once max Wounds stops it) */
  absorbed: number;
}

/**
 * Apply `amount` damage under the Health and Wounds model. Each time the
 * damage reaches the target's Health it takes a Wound, Health resets to
 * max and the excess carries on, until the damage runs out or Wounds
 * reach max (Health is then 0). A target already at max Wounds takes no
 * more Wounds. Pure: the caller stores `health.current` and `wounds`.
 */
export function applyHealthDamage(
  target: HealthTarget,
  amount: number,
  config?: Partial<HealthConfig>
): HealthDamage {
  const track = ensureWoundTrack(target, config);
  const previousHealth = target.hp.current;
  let health = previousHealth;
  let wounds = track.current;
  let remaining = Math.max(0, amount);

  if (wounds >= track.max) {
    health = Math.max(0, health - remaining);
    remaining = 0;
  }
  while (remaining > 0) {
    if (remaining < health) {
      health -= remaining;
      remaining = 0;
      break;
    }
    remaining -= health;
    wounds += 1;
    if (wounds >= track.max) {
      health = 0;
      break;
    }
    health = target.hp.max;
  }

  return {
    health: { previous: previousHealth, current: health, max: target.hp.max },
    wounds: { previous: track.current, current: wounds, max: track.max },
    woundsGained: wounds - track.current,
    atMaxWounds: wounds >= track.max,
    absorbed:
      track.current >= track.max ? previousHealth - health : Math.max(0, amount) - remaining,
  };
}

/**
 * Deal Wounds directly (some attacks and effects skip Health). Stops at
 * max Wounds. Pure: the caller stores `wounds`.
 */
export function applyWounds(
  target: HealthTarget,
  count: number,
  config?: Partial<HealthConfig>
): Pick<HealthDamage, "wounds" | "woundsGained" | "atMaxWounds"> {
  const track = ensureWoundTrack(target, config);
  const current = Math.min(track.max, track.current + Math.max(0, count));
  return {
    wounds: { previous: track.current, current, max: track.max },
    woundsGained: current - track.current,
    atMaxWounds: current >= track.max,
  };
}

/**
 * One roll on a wound table
 */
export interface WoundRoll {
  /** The damage type whose table was rolled */
  damageType: string;
  dice: string;
  roll: number;
  /** The matching row, if any */
  entry?: WoundTableEntry;
}

/**
 * Roll on the wound table for a damage type, matched in any case. A type
 * without a table (or no type) uses the world's default type. Returns
 * undefined when neither has a table. `entry` is missing only when the
 * roll falls in a gap between rows (`validateRulesConfig` rejects those).
 */
export function rollWound(
  config: HealthConfig,
  damageType: string | undefined,
  rng: RNG
): WoundRoll | undefined {
  const tableFor = (t: string | undefined) =>
    t === undefined
      ? undefined
      : Object.keys(config.woundTables).find((k) => k.toLowerCase() === t.toLowerCase());
  const type = tableFor(damageType) ?? tableFor(config.defaultDamageType);
  const table = type === undefined ? undefined : config.woundTables[type];
  if (type === undefined || !table) return undefined;
  const dice = table.dice ?? config.woundDice;
  const roll = rollDice(dice, rng).total;
  const entry = table.entries.find((e) => roll >= e.min && roll <= e.max);
  return { damageType: type, dice, roll, ...(entry ? { entry } : {}) };
}
