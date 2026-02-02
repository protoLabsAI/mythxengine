/**
 * Stress mechanics for FitD-style push/resist
 */

import type {
  Character,
  AbilityName,
  StressConfig,
  StressTracker,
} from "@rpg-mcp/types";
import { BASE_STRESS } from "@rpg-mcp/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";

/**
 * Result of pushing a roll
 */
export interface PushResult {
  /** Bonus to add to the roll */
  bonus: number;
  /** The bonus roll details */
  bonusRoll: {
    expression: string;
    total: number;
    rolls: number[];
  };
  /** Updated stress value */
  newStress: number;
  /** Whether trauma was triggered (exceeded max) */
  traumaTriggered: boolean;
  /** Cost paid */
  stressCost: number;
}

/**
 * Result of resisting a consequence
 */
export interface ResistResult {
  /** Whether the resistance roll reduced the cost */
  reduced: boolean;
  /** The resistance roll */
  resistRoll?: {
    total: number;
    abilityMod: number;
  };
  /** Actual stress cost paid */
  stressCost: number;
  /** Updated stress value */
  newStress: number;
  /** Whether trauma was triggered */
  traumaTriggered: boolean;
}

/**
 * Result of stress recovery
 */
export interface RecoveryResult {
  /** Amount of stress recovered */
  recovered: number;
  /** Updated stress value */
  newStress: number;
}

/**
 * Options for pushing a roll
 */
export interface PushOptions {
  rng: RNG;
  currentStress: number;
  maxStress: number;
  config?: Partial<StressConfig>;
}

/**
 * Push a roll by spending stress for bonus dice
 *
 * @param options - Push options
 * @returns Push result with bonus and new stress
 */
export function pushRoll(options: PushOptions): PushResult {
  const config = { ...BASE_STRESS, ...options.config };
  const bonusRoll = rollDice(config.pushBonus, options.rng);
  const newStress = options.currentStress + config.pushCost;
  const traumaTriggered = newStress > options.maxStress;

  return {
    bonus: bonusRoll.total,
    bonusRoll: {
      expression: config.pushBonus,
      total: bonusRoll.total,
      rolls: bonusRoll.rolls,
    },
    newStress: Math.min(newStress, options.maxStress),
    traumaTriggered,
    stressCost: config.pushCost,
  };
}

/**
 * Severity levels for consequences
 */
export type ConsequenceSeverity = "minor" | "moderate" | "severe";

/**
 * Options for resisting a consequence
 */
export interface ResistOptions {
  character: Character;
  resistAbility: AbilityName;
  severity: ConsequenceSeverity;
  rng: RNG;
  config?: Partial<StressConfig> & {
    /** Threshold for resistance roll reduction (default: 5) */
    resistThreshold?: number;
  };
}

/**
 * Default threshold for resistance roll reduction
 */
export const DEFAULT_RESIST_THRESHOLD = 5;

/**
 * Resist a consequence by spending stress
 *
 * Roll ability to potentially reduce stress cost.
 * Base cost scales with severity: minor=1, moderate=2, severe=3
 *
 * @param options - Resist options
 * @returns Resist result with cost and new stress
 */
export function resistConsequence(options: ResistOptions): ResistResult {
  const config = { ...BASE_STRESS, ...options.config };

  // Severity determines base cost
  const severityCost: Record<ConsequenceSeverity, number> = {
    minor: 1,
    moderate: 2,
    severe: 3,
  };
  const baseCost = severityCost[options.severity];

  // Get current stress (initialize if needed)
  const currentStress = options.character.stress?.current ?? 0;
  const maxStress = options.character.stress?.max ?? config.maxStress;

  // Roll ability to potentially reduce cost
  const abilityMod = options.character.abilities[options.resistAbility] ?? 0;
  const rollResult = rollDice("d6", options.rng);
  const resistTotal = rollResult.total + abilityMod;

  // Reduce cost if roll >= threshold (configurable, default 5)
  const resistThreshold = options.config?.resistThreshold ?? DEFAULT_RESIST_THRESHOLD;
  const reduced = resistTotal >= resistThreshold;
  const finalCost = reduced ? Math.max(1, baseCost - 1) : baseCost;

  const newStress = currentStress + finalCost;
  const traumaTriggered = newStress > maxStress;

  return {
    reduced,
    resistRoll: {
      total: resistTotal,
      abilityMod,
    },
    stressCost: finalCost,
    newStress: Math.min(newStress, maxStress),
    traumaTriggered,
  };
}

/**
 * Options for stress recovery
 */
export interface RecoveryOptions {
  character: Character;
  restType: "short" | "long";
  bonuses?: number;
  config?: Partial<StressConfig>;
}

/**
 * Recover stress during rest
 *
 * @param options - Recovery options
 * @returns Recovery result with amount recovered and new stress
 */
export function recoverStress(options: RecoveryOptions): RecoveryResult {
  const config = { ...BASE_STRESS, ...options.config };
  const currentStress = options.character.stress?.current ?? 0;

  // Determine recovery amount
  let recovery: number;
  if (options.restType === "long") {
    recovery =
      config.recoveryPerLongRest === "all"
        ? currentStress
        : config.recoveryPerLongRest;
  } else {
    recovery = config.recoveryPerShortRest;
  }

  // Add any bonuses (from abilities, conditions, etc.)
  recovery += options.bonuses ?? 0;

  // Can't recover more than current stress
  const actualRecovered = Math.min(recovery, currentStress);

  return {
    recovered: actualRecovered,
    newStress: currentStress - actualRecovered,
  };
}

/**
 * Flashback cost (fixed at 2 stress per design decision)
 */
export const FLASHBACK_COST = 2;

/**
 * Result of a flashback
 */
export interface FlashbackResult {
  /** Stress cost paid */
  stressCost: number;
  /** Updated stress value */
  newStress: number;
  /** Whether trauma was triggered */
  traumaTriggered: boolean;
}

/**
 * Options for flashback
 */
export interface FlashbackOptions {
  character: Character;
  config?: Partial<StressConfig>;
}

/**
 * Execute a flashback (retroactive preparation)
 *
 * Fixed cost of 2 stress (per design decision)
 *
 * @param options - Flashback options
 * @returns Flashback result with cost and new stress
 */
export function executeFlashback(options: FlashbackOptions): FlashbackResult {
  const currentStress = options.character.stress?.current ?? 0;
  const maxStress =
    options.character.stress?.max ??
    options.config?.maxStress ??
    BASE_STRESS.maxStress;

  const newStress = currentStress + FLASHBACK_COST;
  const traumaTriggered = newStress > maxStress;

  return {
    stressCost: FLASHBACK_COST,
    newStress: Math.min(newStress, maxStress),
    traumaTriggered,
  };
}

/**
 * Initialize stress tracker with defaults if not present
 */
export function ensureStressTracker(
  character: Character,
  config?: Partial<StressConfig>
): StressTracker {
  if (character.stress) {
    return character.stress;
  }
  const resolved = { ...BASE_STRESS, ...config };
  return {
    current: 0,
    max: resolved.maxStress,
  };
}

/**
 * Check if character can afford stress cost without triggering trauma
 *
 * Returns true if spending the given stress would remain at or below max.
 */
export function canAffordStress(
  character: Character,
  cost: number
): boolean {
  const current = character.stress?.current ?? 0;
  const max = character.stress?.max ?? BASE_STRESS.maxStress;
  return current + cost <= max;
}
