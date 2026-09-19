/**
 * The tools' one damage path (#786): plain HP by default, or Health and
 * Wounds in worlds whose `mechanics.health.model` is "health_wounds".
 */

import type { Character, Enemy } from "@mythxengine/types";
import {
  applyHealthDamage,
  applyWounds,
  rollWound,
  type RNG,
  type RulesContext,
} from "@mythxengine/engine";

/**
 * One Wound taken, with its wound-table roll when the world has a table
 * for the damage type
 */
export interface WoundTaken {
  damageType?: string;
  roll?: number;
  /** The table row's result, for the GM to narrate and apply */
  result?: string;
  /** This wound calls for a death save */
  deathSave: boolean;
}

/**
 * What damage did to a character or enemy
 */
export interface DamageReport {
  hp: { previous: number; current: number; max: number };
  /** Damage that landed; in the default model, the HP lost */
  damageTaken: number;
  /** Wounds before and after (health_wounds worlds) */
  wounds?: { previous: number; current: number; max: number };
  /** Each Wound taken and its table roll (health_wounds worlds) */
  woundsTaken?: WoundTaken[];
  /** A death save is due: max Wounds, or a wound that calls for one */
  deathSaveRequired?: boolean;
  /** Down: 0 HP in the default model, max Wounds with Wounds */
  defeated: boolean;
}

export interface SufferDamageOptions {
  /** The damage type, for the wound table (the world's default otherwise) */
  damageType?: string;
  /** Wounds dealt directly, skipping Health (health_wounds worlds) */
  wounds?: number;
}

/**
 * Apply damage to a character or enemy by the world's health model,
 * rolling wound tables on `rng`. Mutates the target; the caller saves the
 * session and stores the RNG state.
 */
export function sufferDamage(
  target: Character | Enemy,
  amount: number,
  rules: RulesContext,
  rng: RNG,
  options: SufferDamageOptions = {}
): DamageReport {
  const health = rules.rules.mechanics.health;
  const previous = target.hp.current;

  if (health.model !== "health_wounds") {
    target.hp.current = Math.max(0, previous - Math.max(0, amount));
    return {
      hp: { previous, current: target.hp.current, max: target.hp.max },
      damageTaken: previous - target.hp.current,
      defeated: target.hp.current <= 0,
    };
  }

  const woundsBefore = target.wounds?.current ?? 0;
  let gained = 0;
  let atMaxWounds = false;
  let damageTaken = 0;

  if (options.wounds && options.wounds > 0) {
    const direct = applyWounds(target, options.wounds, health);
    target.wounds = { current: direct.wounds.current, max: direct.wounds.max };
    gained += direct.woundsGained;
    atMaxWounds = direct.atMaxWounds;
  }
  if (amount > 0) {
    const hit = applyHealthDamage(target, amount, health);
    target.hp.current = hit.health.current;
    target.wounds = { current: hit.wounds.current, max: hit.wounds.max };
    gained += hit.woundsGained;
    atMaxWounds = hit.atMaxWounds;
    damageTaken = hit.absorbed;
  }
  const track = target.wounds ?? { current: 0, max: health.maxWounds };

  const woundsTaken: WoundTaken[] = [];
  for (let i = 0; i < gained; i++) {
    const wound = rollWound(health, options.damageType, rng);
    woundsTaken.push({
      ...(wound ? { damageType: wound.damageType, roll: wound.roll } : {}),
      ...(wound?.entry ? { result: wound.entry.result } : {}),
      deathSave: wound?.entry?.deathSave ?? false,
    });
  }

  return {
    hp: { previous, current: target.hp.current, max: target.hp.max },
    damageTaken,
    wounds: { previous: woundsBefore, current: track.current, max: track.max },
    woundsTaken,
    deathSaveRequired: atMaxWounds || woundsTaken.some((w) => w.deathSave),
    defeated: atMaxWounds,
  };
}

/**
 * A short note for a summary, e.g. "2 wounds (Gunshot 7: ...); death save"
 */
export function describeDamage(report: DamageReport): string | undefined {
  if (!report.woundsTaken) return undefined;
  const parts: string[] = [];
  const count = report.woundsTaken.length;
  if (count > 0) parts.push(`${count} wound${count === 1 ? "" : "s"}`);
  if (report.deathSaveRequired) parts.push("death save");
  return parts.length > 0 ? parts.join(", ") : undefined;
}
