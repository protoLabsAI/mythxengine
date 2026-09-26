/**
 * Stress and Trauma types for FitD-style meta-currency mechanics
 */

import { BASE_STRESS, type StressConfig } from "../rules/mechanics.js";

/**
 * Stress tracker for FitD-style meta-currency mechanics.
 *
 * @remarks
 * Characters track stress and can spend it for mechanical benefits. The numbers
 * are the world's `stressConfig`; the defaults ({@link BASE_STRESS}) are:
 * - **Max**: 9
 * - **Push roll**: Spend 2 stress for +1d6 bonus after failure/partial
 * - **Resist consequence**: Spend 1-3 stress (by severity) to reduce/avoid consequence
 * - **Flashback**: Spend 2 stress for retroactive preparation
 *
 * When stress exceeds max, the character gains a {@link Trauma} - a permanent
 * narrative consequence that shapes their personality and creates roleplay hooks.
 *
 * Stress recovers through rest (defaults):
 * - Short rest: Recover 2 stress
 * - Long rest: Recover all stress
 *
 * @example
 * ```typescript
 * // Character has stress: { current: 7, max: 9 }
 *
 * // Push a failed roll
 * await pushRoll({ characterId, originalRoll: 8 });
 * // Stress becomes: { current: 9, max: 9 } - at limit!
 *
 * // Next stress would cause trauma
 * const wouldTrauma = wouldCauseTrauma(character.stress, 1); // true
 * ```
 *
 * @see {@link BASE_STRESS} for default costs and recovery values
 * @see {@link Trauma} for permanent consequences
 */
export interface StressTracker {
  /** Current stress level (minimum to max) */
  current: number;
  /** Maximum stress before trauma (default: 9) */
  max: number;
  /**
   * The lowest rest and recovery can take stress (absent means 0). In the
   * penalty model it rises over a campaign (adjust_stress).
   */
  minimum?: number;
}

/**
 * Permanent narrative consequence from exceeding max stress.
 *
 * @remarks
 * Traumas are lasting effects gained when a character's stress exceeds their max.
 * They shape the character's personality, create roleplay hooks, and persist
 * across sessions. Unlike conditions, traumas cannot be easily removed - they're
 * part of the character's story.
 *
 * Traumas are narrative rather than mechanical. The GM and player use them to
 * inform the character's behavior and decision-making, but they don't impose
 * specific mechanical penalties.
 *
 * @example
 * Common trauma examples:
 * - **Haunted**: Plagued by visions of past failures
 * - **Paranoid**: Sees threats everywhere, trusts no one
 * - **Reckless**: Throws caution to the wind
 * - **Vicious**: Solves problems with violence first
 * - **Obsessed**: Fixated on a goal to the exclusion of all else
 * - **Unstable**: Emotional control is fragile
 *
 * @example
 * ```typescript
 * // When stress exceeds max, gain trauma
 * if (character.stress.current > character.stress.max) {
 *   const trauma: Trauma = {
 *     id: uuid(),
 *     name: "Paranoid",
 *     description: "After the ambush, always expects betrayal",
 *     acquiredAt: new Date().toISOString()
 *   };
 *   character.trauma = [...(character.trauma || []), trauma];
 *   character.stress.current = 0; // Reset stress after trauma
 * }
 * ```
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
 * Type of rest for stress recovery
 */
export type RestType = "short" | "long";

/**
 * A new stress tracker for a world's stressConfig: starting stress, max,
 * and (when above 0) the starting minimum. Stress starts no lower than the
 * minimum, and neither goes past the max.
 */
export function createStressTracker(config: Partial<StressConfig> = {}): StressTracker {
  const { startingStress, startingMinimum, maxStress } = { ...BASE_STRESS, ...config };
  const minimum = Math.min(maxStress, Math.max(0, startingMinimum));
  return {
    current: Math.min(maxStress, Math.max(minimum, startingStress)),
    max: maxStress,
    ...(minimum > 0 ? { minimum } : {}),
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

/**
 * Whether a stress amount can be rolled: a whole number (3, "3", "+2",
 * "-2") or plain dice ("1d10", "-1d6", "2d6+1"): 1–100 dice of 1–100
 * sides, an optional whole-number modifier, no spaces inside and no
 * ability terms. A leading minus relieves the whole roll. Mirrors the
 * engine's dice parser, so an amount this accepts never throws when it's
 * applied.
 */
export function isRollableStressAmount(amount: number | string): boolean {
  if (typeof amount === "number") return Number.isInteger(amount);
  const text = amount.trim();
  if (/^[+-]?\d+$/.test(text)) return true;
  const match = /^[+-]?(\d*)d(\d+)(?:[+-]\d+)?$/i.exec(text);
  if (!match) return false;
  const count = match[1] ? Number(match[1]) : 1;
  const sides = Number(match[2]);
  return count >= 1 && count <= 100 && sides >= 1 && sides <= 100;
}
