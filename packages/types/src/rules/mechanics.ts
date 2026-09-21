/**
 * Core Mechanics Configuration
 *
 * Allows world packs to customize fundamental game mechanics.
 */

import { OutcomeThresholds, DEFAULT_OUTCOME_THRESHOLDS } from "../game/outcome.js";

/**
 * Alias for OutcomeThresholds (for backwards compatibility)
 */
export type OutcomeThresholdsConfig = OutcomeThresholds;

/**
 * Defense calculation configuration
 */
export interface DefenseConfig {
  /** Base defense value before ability modifier (default: 10) */
  base: number;
  /** Which ability adds to defense (default: "AGI") */
  ability?: string;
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
  /** Multiplier applied to damage on a partial-hit / graze (default: 0.5) */
  grazeMultiplier: number;
  /**
   * Armor as a threshold that breaks (default: false, armor subtracts from
   * every hit). When true, a hit below the armor's value is ignored
   * entirely; a hit at or above it destroys the armor and the rest of the
   * damage goes through. Anti-armor weapons ignore and destroy armor.
   */
  armorBreaks: boolean;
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
  /**
   * Doubles are criticals whose kind follows the check: a natural whose
   * last two digits match (00, 11 … 99) is a critical success if the roll
   * succeeded and a critical failure if it failed (default: off)
   */
  doubles?: boolean;
  /** More naturals that are criticals whose kind follows the check */
  conditionalOn?: number[];
  /**
   * Naturals that always fail, as inclusive [min, max] ranges (e.g.
   * [[90, 99]]). They aren't criticals by themselves.
   */
  alwaysFail?: [number, number][];
  /** Naturals that always succeed, as inclusive [min, max] ranges */
  alwaysSucceed?: [number, number][];
}

/**
 * Roll-under system configuration (for d100 systems like Mothership).
 *
 * Critical-roll ranges live on {@link CriticalsConfig.successOn} /
 * `failureOn` — those arrays apply uniformly to roll-over and roll-under
 * systems, so there's no need for a separate range field here.
 */
export interface RollUnderConfig {
  /** Enable roll-under mechanics (default: false) */
  enabled: boolean;
  /** Dice to use for roll-under tests (default: "d100") */
  dice: string;
  /**
   * Read the test die 0-based: a d100 reads 00–99 and a d10 reads 0–9,
   * as percentile systems do (default: false, so a d100 reads 1–100).
   * The RNG draw is identical either way; only the face value shifts.
   */
  zeroBased?: boolean;
}

// OutcomeThresholdsConfig is imported from game/outcome.ts and re-exported above

/**
 * Stress cost per consequence severity for the resist mechanic.
 */
export interface ResistSeverityCosts {
  minor: number;
  moderate: number;
  severe: number;
}

/**
 * World-overridable keyword sets and defaults for the equipment-string
 * parser. The default set is fantasy-leaning ("bow", "crossbow", …);
 * sci-fi or non-English worlds can replace it.
 */
export interface EquipmentParsingConfig {
  /**
   * Property keywords that flag a weapon as ranged. Matching is case-
   * insensitive substring (e.g. "longbow" matches keyword "bow").
   */
  rangedKeywords: string[];
  /**
   * Mapping from a property word (lowercased) to an ability id. Used to
   * recognise explicit ability overrides like "(d6, WIT)".
   */
  abilityKeywords: Record<string, string>;
  /** Ability used for melee weapons when no explicit ability is given. */
  defaultMeleeAbility: string;
  /** Ability used for ranged weapons when no explicit ability is given. */
  defaultRangedAbility: string;
  /** Damage expression used when no dice can be parsed from the props. */
  defaultDamage: string;
}

/**
 * Stress mechanics configuration (FitD style)
 */
export interface StressConfig {
  /**
   * How stress works (default "currency").
   * - "currency": a Forged-in-the-Dark meta-currency, spent to push,
   *   resist and flashback, with trauma past the max.
   * - "penalty": stress piles up as a penalty. Every failed roll_test adds
   *   `gainOnFailure`, rest brings it down no lower than the character's
   *   minimum, and stress past the max follows `overflow`.
   */
  model: "currency" | "penalty";
  /** Stress a failed roll_test adds in the penalty model (default: 1) */
  gainOnFailure: number;
  /** A new stress tracker's stress (default: 0) */
  startingStress: number;
  /**
   * A new stress tracker's minimum (default: 0). Rest and recovery never
   * take stress below a character's minimum; adjust_stress can raise it.
   */
  startingMinimum: number;
  /**
   * What stress gained past the max does in the penalty model (default
   * "cap"): "cap" drops it; "reduce_ability" takes it off the ability the
   * failed roll tested instead (never below the ability's minimum).
   */
  overflow: "cap" | "reduce_ability";
  /** Maximum stress before trauma (default: 9) */
  maxStress: number;
  /** Stress cost to push a roll (default: 2) */
  pushCost: number;
  /** Dice to roll for push bonus (default: "1d6") */
  pushBonus: string;
  /** Stress cost to flashback / retroactively prepare (default: 2) */
  flashbackCost: number;
  /** Stress cost per severity for resisting a consequence (default 1/2/3) */
  resistSeverityCosts: ResistSeverityCosts;
  /**
   * Resistance roll threshold — if d6 + ability ≥ this, base cost is reduced
   * by 1 (floor 1). (default: 5)
   */
  resistThreshold: number;
  /** Stress recovered per short rest (default: 2) */
  recoveryPerShortRest: number;
  /** Stress recovered per long rest (default: "all") */
  recoveryPerLongRest: "all" | number;
}

/**
 * Base stress configuration (Blades in the Dark defaults)
 */
export const BASE_STRESS: StressConfig = {
  model: "currency",
  gainOnFailure: 1,
  startingStress: 0,
  startingMinimum: 0,
  overflow: "cap",
  maxStress: 9,
  pushCost: 2,
  pushBonus: "1d6",
  flashbackCost: 2,
  resistSeverityCosts: { minor: 1, moderate: 2, severe: 3 },
  resistThreshold: 5,
  recoveryPerShortRest: 2,
  recoveryPerLongRest: "all",
};

/**
 * The Forged-in-the-Dark layer the default rules run on every roll. A world
 * whose system has none of it (e.g. a d100 roll-under horror game) turns the
 * parts off; each is independent.
 */
export interface FitdConfig {
  /** Rolls are framed by position and effect, and effect scales attack damage (default: true) */
  positionEffect: boolean;
  /** Rolls suggest GM moves and consequence guidance (default: true) */
  gmMoves: boolean;
  /** Stress can be spent to push a roll, resist a consequence or flash back (default: true) */
  stressSpends: boolean;
  /** Clocks named on a roll tick on partials and failures (default: true) */
  clockAutoTick: boolean;
}

/**
 * Base FitD layer: all of it on
 */
export const BASE_FITD: FitdConfig = {
  positionEffect: true,
  gmMoves: true,
  stressSpends: true,
  clockAutoTick: true,
};

/**
 * One row of a wound table: the rolls it covers and what happens
 */
export interface WoundTableEntry {
  /** Lowest roll for this row (inclusive) */
  min: number;
  /** Highest roll for this row (inclusive) */
  max: number;
  /** What the wound does, for the GM to narrate and apply */
  result: string;
  /** This wound calls for a death save */
  deathSave?: boolean;
}

/**
 * A wound table for one damage type
 */
export interface WoundTable {
  /** Dice rolled on the table (default: the world's `woundDice`) */
  dice?: string;
  entries: WoundTableEntry[];
}

/**
 * How damage hurts characters and enemies
 */
export interface HealthConfig {
  /**
   * "hp" (default): damage comes off HP, which stops at 0.
   * "health_wounds": damage comes off Health; at 0 the target takes a
   * Wound (rolled on the wound table for the damage type), Health resets
   * to its max and the excess carries over. At max Wounds a death save is
   * due.
   */
  model: "hp" | "health_wounds";
  /** Max Wounds for a new character or enemy (default: 2) */
  maxWounds: number;
  /** Dice rolled on a wound table that doesn't set its own (default: "1d10") */
  woundDice: string;
  /** Wound tables keyed by damage type (world-pack data) */
  woundTables: Record<string, WoundTable>;
  /** The table for damage without a type */
  defaultDamageType?: string;
  /** The custom test the GM runs when a death save is due */
  deathSaveTestId?: string;
}

/**
 * Base health configuration: plain HP
 */
export const BASE_HEALTH: HealthConfig = {
  model: "hp",
  maxWounds: 2,
  woundDice: "1d10",
  woundTables: {},
};

/**
 * Full mechanics configuration for a world pack
 */
export interface MechanicsConfig {
  /** How combat rolls: attacks, defense and initiative */
  combat?: Partial<CombatConfig>;
  /** Defense calculation */
  defense?: Partial<DefenseConfig>;
  /** Damage calculation */
  damage?: Partial<DamageConfig>;
  /** Critical rules */
  criticals?: Partial<CriticalsConfig>;
  /** Roll-under system (for d100 games) */
  rollUnder?: RollUnderConfig;
  /** Default resistance multiplier (default: 0.5) */
  resistanceMultiplier?: number;
  /** Default vulnerability multiplier (default: 2.0) */
  vulnerabilityMultiplier?: number;
  /** Outcome thresholds for three-tier resolution */
  outcomeThresholds?: Partial<OutcomeThresholdsConfig>;
  /** Stress mechanics configuration */
  stressConfig?: Partial<StressConfig>;
  /** Equipment-string parser tables and defaults */
  equipmentParsing?: Partial<EquipmentParsingConfig>;
  /** Which parts of the Forged-in-the-Dark layer the world uses */
  fitd?: Partial<FitdConfig>;
  /** Health model: plain HP, or Health and Wounds */
  health?: Partial<HealthConfig>;
}

/**
 * How combat rolls (#788).
 *
 * The defaults are what the engine always did: attacks roll a d20 against
 * a defense target, and initiative rolls a d20. A world whose checks are
 * roll-under (#781) usually sets every one of these to `"check"` /
 * `"none"`, so an attack is an ordinary check of the weapon's ability on
 * the world's test die, with that die's critical rules (#782).
 */
export interface CombatConfig {
  /**
   * `"d20"`: d20 + ability + skill against a defense target.
   * `"check"`: an ordinary test of the weapon's ability on the test die,
   * carrying skill, conditions and advantage as any other check does.
   */
  attack: "d20" | "check";
  /**
   * `"target"`: the defense target (`defense.base` + the defense ability).
   * `"none"`: the attack check alone decides — the defender's numbers are
   * already in the fiction, not in a target.
   * `"opposed"`: the defender tests its defense ability too, and the
   * attacker hits only by succeeding with the better result.
   */
  defense: "target" | "none" | "opposed";
  /**
   * `"d20"`: initiative is a d20 roll, ordered high to low.
   * `"check"`: each character tests the initiative ability; those who
   * succeed act before the enemies, those who fail act after, and the
   * enemies keep their own order between them.
   */
  initiative: "d20" | "check";
  /** The ability an opposed defense tests (default: the defense ability). */
  defenseAbility?: string;
  /** The ability an initiative check tests (default: the defense ability). */
  initiativeAbility?: string;
}

export const BASE_COMBAT: CombatConfig = {
  attack: "d20",
  defense: "target",
  initiative: "d20",
};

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
  grazeMultiplier: 0.5,
  armorBreaks: false,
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
 * Base equipment-parsing configuration (fantasy-leaning English defaults).
 */
export const BASE_EQUIPMENT_PARSING: EquipmentParsingConfig = {
  rangedKeywords: ["ranged", "thrown", "bow", "crossbow", "sling"],
  abilityKeywords: {
    str: "STR",
    agi: "AGI",
    wit: "WIT",
    con: "CON",
    strength: "STR",
    agility: "AGI",
    dexterity: "AGI",
    dex: "AGI",
  },
  defaultMeleeAbility: "STR",
  defaultRangedAbility: "AGI",
  defaultDamage: "d4",
};

/**
 * Fully resolved mechanics with all defaults applied
 */
export interface ResolvedMechanics {
  combat: CombatConfig;
  defense: DefenseConfig;
  damage: DamageConfig;
  criticals: CriticalsConfig;
  rollUnder?: RollUnderConfig;
  resistanceMultiplier: number;
  vulnerabilityMultiplier: number;
  outcomeThresholds: OutcomeThresholdsConfig;
  stressConfig: StressConfig;
  equipmentParsing: EquipmentParsingConfig;
  fitd: FitdConfig;
  health: HealthConfig;
}

/**
 * Resolve mechanics configuration with defaults
 */
export function resolveMechanics(config?: MechanicsConfig): ResolvedMechanics {
  return {
    combat: { ...BASE_COMBAT, ...config?.combat },
    defense: { ...BASE_DEFENSE, ...config?.defense },
    damage: { ...BASE_DAMAGE, ...config?.damage },
    criticals: { ...BASE_CRITICALS, ...config?.criticals },
    rollUnder: config?.rollUnder,
    resistanceMultiplier: config?.resistanceMultiplier ?? 0.5,
    vulnerabilityMultiplier: config?.vulnerabilityMultiplier ?? 2.0,
    outcomeThresholds: { ...DEFAULT_OUTCOME_THRESHOLDS, ...config?.outcomeThresholds },
    stressConfig: { ...BASE_STRESS, ...config?.stressConfig },
    equipmentParsing: { ...BASE_EQUIPMENT_PARSING, ...config?.equipmentParsing },
    fitd: { ...BASE_FITD, ...config?.fitd },
    health: { ...BASE_HEALTH, ...config?.health },
  };
}

/**
 * Check if a natural roll is a critical success
 */
export function isCriticalSuccess(natural: number, criticals: CriticalsConfig): boolean {
  return criticals.successOn.includes(natural);
}

/**
 * Check if a natural roll is a critical failure
 */
export function isCriticalFailure(natural: number, criticals: CriticalsConfig): boolean {
  return criticals.failureOn.includes(natural);
}
