/**
 * Core Mechanics Configuration
 *
 * Allows world packs to customize fundamental game mechanics.
 */

/**
 * Defense calculation configuration
 */
export interface DefenseConfig {
  /** Base defense value before ability modifier (default: 10) */
  base: number;
  /** Which ability adds to defense (default: "AGI") */
  ability?: string;
  /**
   * Advanced: Custom formula using template syntax.
   * Available variables: {base}, {ability_id}, {armor}
   * Example: "{base} + {AGI} + {armor}"
   */
  formula?: string;
}

/**
 * Damage calculation configuration
 */
export interface DamageConfig {
  /** Add ability modifier to damage (default: true) */
  addAbility: boolean;
  /** Subtract armor from damage (default: true) */
  subtractArmor: boolean;
  /** Minimum damage after all modifiers (default: 0) */
  minimumDamage: number;
}

/**
 * Critical hit/miss configuration
 */
export interface CriticalsConfig {
  /** Natural rolls that count as critical success (default: [20]) */
  successOn: number[];
  /** Natural rolls that count as critical failure (default: [1]) */
  failureOn: number[];
  /** Damage multiplier on critical hit (default: 2) */
  damageMultiplier: number;
  /** Critical success always succeeds regardless of total (default: true) */
  autoSuccess: boolean;
  /** Critical failure always fails regardless of total (default: true) */
  autoFailure: boolean;
}

/**
 * Roll-under system configuration (for d100 systems like Mothership)
 */
export interface RollUnderConfig {
  /** Enable roll-under mechanics (default: false) */
  enabled: boolean;
  /** Dice to use for roll-under tests (default: "d100") */
  dice: string;
  /** Critical success range (e.g., [1, 5] means 1-5 is critical) */
  criticalSuccessRange?: [number, number];
  /** Critical failure range (e.g., [96, 100]) */
  criticalFailureRange?: [number, number];
}

/**
 * Advantage/disadvantage configuration
 */
export interface AdvantageConfig {
  /** Dice to roll for advantage/disadvantage (default: "d20") */
  dice: string;
  /** How advantage works (default: "best_of_two") */
  advantageMethod: "best_of_two" | "reroll_failures" | "bonus";
  /** If bonus method, the bonus amount */
  bonusAmount?: number;
}

/**
 * Outcome thresholds for three-tier resolution (FitD/PbtA style)
 */
export interface OutcomeThresholdsConfig {
  /** Margin >= this is critical success (default: 10) */
  criticalSuccess: number;
  /** Margin >= this is success (default: 0) */
  success: number;
  /** Margin >= this is partial success (default: -4) */
  partial: number;
}

/**
 * Stress mechanics configuration (FitD style)
 */
export interface StressConfig {
  /** Maximum stress before trauma (default: 9) */
  maxStress: number;
  /** Stress cost to push a roll (default: 2) */
  pushCost: number;
  /** Dice to roll for push bonus (default: "1d6") */
  pushBonus: string;
  /** Base stress cost to resist a consequence (default: 2) */
  resistCost: number;
  /** Stress recovered per short rest (default: 2) */
  recoveryPerShortRest: number;
  /** Stress recovered per long rest (default: "all") */
  recoveryPerLongRest: "all" | number;
}

/**
 * Base outcome thresholds
 * Partial range of -4 to -1 means ~20% of failures become partial
 */
export const BASE_OUTCOME_THRESHOLDS: OutcomeThresholdsConfig = {
  criticalSuccess: 10,
  success: 0,
  partial: -4,
};

/**
 * Base stress configuration (Blades in the Dark defaults)
 */
export const BASE_STRESS: StressConfig = {
  maxStress: 9,
  pushCost: 2,
  pushBonus: "1d6",
  resistCost: 2,
  recoveryPerShortRest: 2,
  recoveryPerLongRest: "all",
};

/**
 * Full mechanics configuration for a world pack
 */
export interface MechanicsConfig {
  /** Defense calculation */
  defense?: Partial<DefenseConfig>;
  /** Damage calculation */
  damage?: Partial<DamageConfig>;
  /** Critical rules */
  criticals?: Partial<CriticalsConfig>;
  /** Roll-under system (for d100 games) */
  rollUnder?: RollUnderConfig;
  /** Advantage/disadvantage mechanics */
  advantage?: Partial<AdvantageConfig>;
  /** Default resistance multiplier (default: 0.5) */
  resistanceMultiplier?: number;
  /** Default vulnerability multiplier (default: 2.0) */
  vulnerabilityMultiplier?: number;
  /** Outcome thresholds for three-tier resolution */
  outcomeThresholds?: Partial<OutcomeThresholdsConfig>;
  /** Stress mechanics configuration */
  stressConfig?: Partial<StressConfig>;
}

/**
 * Base defense configuration
 */
export const BASE_DEFENSE: DefenseConfig = {
  base: 10,
  ability: "AGI",
};

/**
 * Base damage configuration
 */
export const BASE_DAMAGE: DamageConfig = {
  addAbility: true,
  subtractArmor: true,
  minimumDamage: 0,
};

/**
 * Base critical configuration
 */
export const BASE_CRITICALS: CriticalsConfig = {
  successOn: [20],
  failureOn: [1],
  damageMultiplier: 2,
  autoSuccess: true,
  autoFailure: true,
};

/**
 * Base advantage configuration
 */
export const BASE_ADVANTAGE: AdvantageConfig = {
  dice: "d20",
  advantageMethod: "best_of_two",
};

/**
 * Fully resolved mechanics with all defaults applied
 */
export interface ResolvedMechanics {
  defense: DefenseConfig;
  damage: DamageConfig;
  criticals: CriticalsConfig;
  rollUnder?: RollUnderConfig;
  advantage: AdvantageConfig;
  resistanceMultiplier: number;
  vulnerabilityMultiplier: number;
  outcomeThresholds: OutcomeThresholdsConfig;
  stressConfig: StressConfig;
}

/**
 * Resolve mechanics configuration with defaults
 */
export function resolveMechanics(config?: MechanicsConfig): ResolvedMechanics {
  return {
    defense: { ...BASE_DEFENSE, ...config?.defense },
    damage: { ...BASE_DAMAGE, ...config?.damage },
    criticals: { ...BASE_CRITICALS, ...config?.criticals },
    rollUnder: config?.rollUnder,
    advantage: { ...BASE_ADVANTAGE, ...config?.advantage },
    resistanceMultiplier: config?.resistanceMultiplier ?? 0.5,
    vulnerabilityMultiplier: config?.vulnerabilityMultiplier ?? 2.0,
    outcomeThresholds: { ...BASE_OUTCOME_THRESHOLDS, ...config?.outcomeThresholds },
    stressConfig: { ...BASE_STRESS, ...config?.stressConfig },
  };
}

/**
 * Check if a natural roll is a critical success
 */
export function isCriticalSuccess(
  natural: number,
  criticals: CriticalsConfig
): boolean {
  return criticals.successOn.includes(natural);
}

/**
 * Check if a natural roll is a critical failure
 */
export function isCriticalFailure(
  natural: number,
  criticals: CriticalsConfig
): boolean {
  return criticals.failureOn.includes(natural);
}
