/**
 * Core ability system
 */

/**
 * The four core abilities - modifiers range from -3 to +3
 */
export interface Abilities {
  /** Physical power, melee damage, carrying */
  STR: number;
  /** Speed, reflexes, ranged attacks, defense */
  AGI: number;
  /** Intelligence, perception, social, magic */
  WIT: number;
  /** Toughness, HP, endurance, resistance */
  CON: number;
  /** Allow indexing by ability name string */
  [key: string]: number;
}

export type AbilityName = keyof Abilities;

/** Minimum ability modifier */
export const ABILITY_MIN = -3;

/** Maximum ability modifier */
export const ABILITY_MAX = 3;

/**
 * Create default abilities (all zero)
 */
export function createDefaultAbilities(): Abilities {
  return { STR: 0, AGI: 0, WIT: 0, CON: 0 };
}

/**
 * Validate ability value is within range
 */
export function isValidAbilityValue(value: number): boolean {
  return Number.isInteger(value) && value >= ABILITY_MIN && value <= ABILITY_MAX;
}
