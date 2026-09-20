/**
 * Stress mechanics: FitD-style push/resist/flashback (the "currency"
 * model) and stress as an accumulating penalty (the "penalty" model)
 */

import type {
  Character,
  AbilityName,
  StressConfig,
  StressTracker,
  ConsequenceSeverity,
  HealthConfig,
} from "@mythxengine/types";
import { BASE_STRESS, createStressTracker } from "@mythxengine/types";
import type { RNG } from "../rng/rng.js";
import { rollDice } from "../dice/roller.js";
import { ensureWoundTrack } from "./health.js";

export type { ConsequenceSeverity };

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
  /** Base cost from severity table (before reduction) */
  baseCost: number;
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
 * Options for resisting a consequence
 */
export interface ResistOptions {
  character: Character;
  resistAbility: AbilityName;
  severity: ConsequenceSeverity;
  rng: RNG;
  config?: Partial<StressConfig>;
}

/**
 * Resist a consequence by spending stress.
 *
 * Roll d6 + ability to potentially reduce stress cost. The base cost,
 * threshold, and reduction floor all come from {@link StressConfig}.
 */
export function resistConsequence(options: ResistOptions): ResistResult {
  const config = { ...BASE_STRESS, ...options.config };

  const baseCost = config.resistSeverityCosts[options.severity];

  const currentStress = options.character.stress?.current ?? 0;
  const maxStress = options.character.stress?.max ?? config.maxStress;

  const abilityMod = options.character.abilities[options.resistAbility] ?? 0;
  const rollResult = rollDice("d6", options.rng);
  const resistTotal = rollResult.total + abilityMod;

  const reduced = resistTotal >= config.resistThreshold;
  // A reduction never costs more than not reducing: the floor of 1 is for
  // costs there is something to reduce, and a world can set a cost of 0.
  const finalCost = reduced ? Math.min(baseCost, Math.max(1, baseCost - 1)) : baseCost;

  const newStress = currentStress + finalCost;
  const traumaTriggered = newStress > maxStress;

  return {
    reduced,
    resistRoll: {
      total: resistTotal,
      abilityMod,
    },
    baseCost,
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
    recovery = config.recoveryPerLongRest === "all" ? currentStress : config.recoveryPerLongRest;
  } else {
    recovery = config.recoveryPerShortRest;
  }

  // Add any bonuses (from abilities, conditions, etc.)
  recovery += options.bonuses ?? 0;

  // Can't recover below the character's minimum stress
  const minimum = options.character.stress?.minimum ?? 0;
  const actualRecovered = Math.max(0, Math.min(recovery, currentStress - minimum));

  return {
    recovered: actualRecovered,
    newStress: currentStress - actualRecovered,
  };
}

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
 * Execute a flashback (retroactive preparation).
 *
 * Cost comes from {@link StressConfig.flashbackCost} (default 2).
 */
export function executeFlashback(options: FlashbackOptions): FlashbackResult {
  const config = { ...BASE_STRESS, ...options.config };
  const currentStress = options.character.stress?.current ?? 0;
  const maxStress = options.character.stress?.max ?? config.maxStress;

  const newStress = currentStress + config.flashbackCost;
  const traumaTriggered = newStress > maxStress;

  return {
    stressCost: config.flashbackCost,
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
  return createStressTracker(config);
}

/**
 * Result of changing a tracker's stress
 */
export interface StressChange {
  previous: number;
  current: number;
  /** Stress that would have gone past the max (0 when none) */
  overflow: number;
}

/**
 * Change a tracker's stress by `amount` (negative relieves it). Stress
 * stays between the tracker's minimum and its max; what would have gone
 * past the max comes back as `overflow`, for the caller to apply by the
 * world's `stressConfig.overflow`. Pure: the caller stores `current`.
 */
export function changeStress(tracker: StressTracker, amount: number): StressChange {
  const minimum = tracker.minimum ?? 0;
  const target = tracker.current + amount;
  return {
    previous: tracker.current,
    current: Math.min(tracker.max, Math.max(minimum, target)),
    overflow: Math.max(0, target - tracker.max),
  };
}

/**
 * Result of changing a tracker's minimum
 */
export interface StressMinimumChange {
  previousMinimum: number;
  minimum: number;
  /** Stress after the change: raised to the new minimum if it was below */
  current: number;
}

/**
 * Change a tracker's minimum by `delta`, keeping it between 0 and the
 * max. Stress below the new minimum rises to it. Pure: the caller stores
 * `minimum` and `current`.
 */
export function changeStressMinimum(tracker: StressTracker, delta: number): StressMinimumChange {
  const previousMinimum = tracker.minimum ?? 0;
  const minimum = Math.min(tracker.max, Math.max(0, previousMinimum + delta));
  return { previousMinimum, minimum, current: Math.max(tracker.current, minimum) };
}

/**
 * Check if character can afford stress cost without triggering trauma
 *
 * Returns true if spending the given stress would remain at or below max.
 */
export function canAffordStress(character: Character, cost: number): boolean {
  const current = character.stress?.current ?? 0;
  const max = character.stress?.max ?? BASE_STRESS.maxStress;
  return current + cost <= max;
}

/**
 * A character's stress as custom-test formula values: `{STRESS}` is its
 * current stress and `{STRESS_MIN}` its minimum (from the world's starting
 * values when it has no tracker yet). A world ability with the same id
 * takes precedence, so callers spread these before the abilities.
 */
export function stressFormulaValues(
  character: Character,
  config?: Partial<StressConfig>
): Record<string, number> {
  const tracker = ensureStressTracker(character, config);
  return { STRESS: tracker.current, STRESS_MIN: tracker.minimum ?? 0 };
}

/**
 * A character's trackers as custom-test formula values: its stress
 * (`{STRESS}`, `{STRESS_MIN}`), Health (`{HEALTH}`, `{HEALTH_MAX}`) and
 * Wounds (`{WOUNDS}`, `{WOUNDS_MAX}`; from the world's max Wounds when it
 * has no wound track yet). A world ability with the same id takes
 * precedence, so callers spread these before the abilities.
 */
export function trackerFormulaValues(
  character: Character,
  config?: Partial<StressConfig>,
  healthConfig?: Partial<HealthConfig>
): Record<string, number> {
  const wounds = ensureWoundTrack(character, healthConfig);
  return {
    ...stressFormulaValues(character, config),
    HEALTH: character.hp.current,
    HEALTH_MAX: character.hp.max,
    WOUNDS: wounds.current,
    WOUNDS_MAX: wounds.max,
  };
}
