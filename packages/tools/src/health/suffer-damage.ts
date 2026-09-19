/**
 * The tools' one damage path (#786): plain HP by default, or Health and
 * Wounds in worlds whose `mechanics.health.model` is "health_wounds".
 */

import type { Character, Enemy, Weapon } from "@mythxengine/types";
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
  /** The world's death-save custom test, when one is due and the world names it */
  deathSaveTestId?: string;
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
 * A weapon's damage type for the wound table: its `damageType`, else the
 * first property that names one of the world's wound tables, so an
 * equipment string like "Revolver (2d10, gunshot)" carries its type.
 */
export function weaponDamageType(weapon: Weapon, rules: RulesContext): string | undefined {
  if (weapon.damageType) return weapon.damageType;
  const tables = Object.keys(rules.rules.mechanics.health.woundTables);
  return (weapon.properties ?? []).find((p) =>
    tables.some((t) => t.toLowerCase() === p.trim().toLowerCase())
  );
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
    if (options.wounds && options.wounds > 0) {
      throw new Error(
        'This world has no Wounds (mechanics.health.model is "hp"): deal damage instead.'
      );
    }
    target.hp.current = Math.max(0, previous - Math.max(0, amount));
    return {
      hp: { previous, current: target.hp.current, max: target.hp.max },
      damageTaken: previous - target.hp.current,
      defeated: target.hp.current <= 0,
    };
  }

  // Work on a copy and roll the wound tables (the part that can throw)
  // before touching the target
  const woundsBefore = target.wounds?.current ?? 0;
  const scratch = {
    hp: { ...target.hp },
    wounds: target.wounds ? { ...target.wounds } : undefined,
  };
  let gained = 0;
  let atMaxWounds = false;
  let damageTaken = 0;

  if (options.wounds && options.wounds > 0) {
    const direct = applyWounds(scratch, options.wounds, health);
    scratch.wounds = { current: direct.wounds.current, max: direct.wounds.max };
    gained += direct.woundsGained;
    atMaxWounds = direct.atMaxWounds;
  }
  if (amount > 0) {
    const hit = applyHealthDamage(scratch, amount, health);
    scratch.hp.current = hit.health.current;
    scratch.wounds = { current: hit.wounds.current, max: hit.wounds.max };
    gained += hit.woundsGained;
    atMaxWounds = hit.atMaxWounds;
    damageTaken = hit.absorbed;
  }
  const track = scratch.wounds ?? { current: 0, max: health.maxWounds };
  // At max Wounds the target is down, and Health is 0 however it got there
  const down = atMaxWounds || track.current >= track.max;
  if (down && scratch.wounds) scratch.hp.current = 0;

  const woundsTaken: WoundTaken[] = [];
  for (let i = 0; i < gained; i++) {
    const wound = rollWound(health, options.damageType, rng);
    woundsTaken.push({
      ...(wound ? { damageType: wound.damageType, roll: wound.roll } : {}),
      ...(wound?.entry ? { result: wound.entry.result } : {}),
      deathSave: wound?.entry?.deathSave ?? false,
    });
  }

  target.hp.current = scratch.hp.current;
  if (scratch.wounds) target.wounds = scratch.wounds;

  const deathSaveRequired = gained > 0 && (atMaxWounds || woundsTaken.some((w) => w.deathSave));
  return {
    hp: { previous, current: target.hp.current, max: target.hp.max },
    damageTaken,
    wounds: { previous: woundsBefore, current: track.current, max: track.max },
    woundsTaken,
    deathSaveRequired,
    ...(deathSaveRequired && health.deathSaveTestId
      ? { deathSaveTestId: health.deathSaveTestId }
      : {}),
    defeated: down,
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

/**
 * Down at max Wounds (worlds with Health and Wounds): Health stays at 0 and
 * healing Health waits until a Wound is treated
 */
export function isDownFromWounds(target: Character | Enemy, rules: RulesContext): boolean {
  return (
    rules.rules.mechanics.health.model === "health_wounds" &&
    !!target.wounds &&
    target.wounds.current >= target.wounds.max
  );
}
