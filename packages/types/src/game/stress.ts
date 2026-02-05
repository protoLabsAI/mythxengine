/**
 * Stress and Trauma types for FitD-style meta-currency mechanics
 */

/**
 * Stress tracker for push/resist mechanics
 *
 * Characters can spend stress to:
 * - Push their roll (+1d6 bonus for 2 stress)
 * - Resist consequences (1-3 stress by severity)
 * - Use flashbacks (2 stress for retroactive prep)
 *
 * When stress exceeds max, character gains trauma.
 */
export interface StressTracker {
  /** Current stress level (0 to max) */
  current: number;
  /** Maximum stress before trauma (default: 9) */
  max: number;
}

/**
 * Permanent narrative consequence from exceeding max stress
 *
 * Traumas are lasting effects that shape the character's personality
 * and create interesting roleplay hooks.
 *
 * Examples:
 * - "Haunted" - Plagued by visions of past failures
 * - "Paranoid" - Sees threats everywhere
 * - "Reckless" - Throws caution to the wind
 * - "Vicious" - Solves problems with violence first
 */
export interface Trauma {
  /** Unique identifier */
  id: string;
  /** Name of the trauma (e.g., "Haunted", "Paranoid") */
  name: string;
  /** Description of how this affects the character */
  description: string;
  /** When this trauma was acquired (ISO timestamp) */
  acquiredAt: string;
}

/**
 * Severity levels for consequences that can be resisted
 */
export type ConsequenceSeverity = "minor" | "moderate" | "severe";

/**
 * Stress cost for resisting consequences by severity
 */
export const RESIST_COSTS: Record<ConsequenceSeverity, number> = {
  minor: 1,
  moderate: 2,
  severe: 3,
};

/**
 * Default stress configuration
 */
export const DEFAULT_STRESS_CONFIG = {
  /** Maximum stress before trauma */
  maxStress: 9,
  /** Stress cost to push a roll */
  pushCost: 2,
  /** Stress cost for flashback */
  flashbackCost: 2,
  /** Stress recovered on short rest */
  shortRestRecovery: 2,
  /** Stress recovered on long rest (full) */
  longRestRecovery: Infinity,
} as const;

/**
 * Type of rest for stress recovery
 */
export type RestType = "short" | "long";

/**
 * Create an empty stress tracker
 */
export function createStressTracker(max: number = DEFAULT_STRESS_CONFIG.maxStress): StressTracker {
  return {
    current: 0,
    max,
  };
}

/**
 * Check if a character has room for more stress
 */
export function canTakeStress(tracker: StressTracker, amount: number): boolean {
  return tracker.current + amount <= tracker.max;
}

/**
 * Calculate how much stress would overflow (causing trauma)
 */
export function calculateOverflow(tracker: StressTracker, amount: number): number {
  return Math.max(0, tracker.current + amount - tracker.max);
}

/**
 * Check if adding stress would cause trauma
 */
export function wouldCauseTrauma(tracker: StressTracker, amount: number): boolean {
  return calculateOverflow(tracker, amount) > 0;
}
