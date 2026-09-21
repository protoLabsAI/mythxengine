/**
 * Outcome determination for three-tier resolution
 */

import type { OutcomeType, OutcomeThresholdsConfig, CriticalsConfig } from "@mythxengine/types";
import {
  isSuccessful as isSuccessfulType,
  isPartialOrWorse as isPartialOrWorseType,
  outcomeAllowsEffect as outcomeAllowsEffectType,
  outcomeSeverity as outcomeSeverityType,
  DEFAULT_OUTCOME_THRESHOLDS,
} from "@mythxengine/types";

// Re-export type utilities for convenience
export const isSuccessful = isSuccessfulType;
export const isPartialOrWorse = isPartialOrWorseType;
export const outcomeAllowsEffect = outcomeAllowsEffectType;
export const outcomeSeverity = outcomeSeverityType;
export { DEFAULT_OUTCOME_THRESHOLDS };

/**
 * Determine the outcome based on margin and critical rolls
 *
 * @param margin - The roll total minus difficulty (positive = beat DC)
 * @param natural - The natural die roll (for critical detection)
 * @param thresholds - Margin thresholds for each outcome tier
 * @param criticalRolls - Which natural rolls are critical success/failure
 * @returns The determined outcome type
 */
export function determineOutcome(
  margin: number,
  natural: number,
  thresholds: OutcomeThresholdsConfig,
  criticalRolls: { success: number[]; failure: number[] }
): OutcomeType {
  // Critical rolls override margin-based determination
  if (criticalRolls.success.includes(natural)) {
    return "critical_success";
  }
  if (criticalRolls.failure.includes(natural)) {
    return "critical_failure";
  }

  // Margin-based determination
  if (margin >= thresholds.criticalSuccess) {
    return "critical_success";
  }
  if (margin >= thresholds.success) {
    return "success";
  }
  if (margin >= thresholds.partial) {
    return "partial";
  }
  return "failure";
}

/**
 * Determine outcome from mechanics config
 *
 * Respects autoSuccess/autoFailure flags - if false, critical rolls
 * are not passed through and only margin-based determination is used.
 */
export function determineOutcomeFromConfig(
  margin: number,
  natural: number,
  thresholds: OutcomeThresholdsConfig,
  criticals: CriticalsConfig
): OutcomeType {
  // 1. Unconditional criticals (e.g. a natural 20; 00 and 99 on a d100)
  if (criticals.autoSuccess && criticals.successOn.includes(natural)) return "critical_success";
  if (criticals.autoFailure && criticals.failureOn.includes(natural)) return "critical_failure";
  // 2. Naturals that always fail (a cap) or always succeed (a floor: a
  // margin that earned a critical success keeps it), else 3. the margin
  const byMargin = determineOutcome(margin, natural, thresholds, { success: [], failure: [] });
  const base: OutcomeType = inRanges(natural, criticals.alwaysFail)
    ? "failure"
    : inRanges(natural, criticals.alwaysSucceed) && !isSuccessful(byMargin)
      ? "success"
      : byMargin;
  // 4. A conditional critical (doubles) takes the kind of the check: a
  // partial isn't a success (in roll-under it's a near miss)
  if (isConditionalCritical(natural, criticals)) {
    return isSuccessful(base) ? "critical_success" : "critical_failure";
  }
  return base;
}

/** A natural whose last two digits match: 00, 11 … 99 */
export function isDoubles(natural: number): boolean {
  const lastTwo = ((natural % 100) + 100) % 100;
  return Math.floor(lastTwo / 10) === lastTwo % 10;
}

/**
 * A natural that is a critical whose kind follows the check: doubles (when
 * the world counts them) or one listed in `conditionalOn`
 */
export function isConditionalCritical(natural: number, criticals: CriticalsConfig): boolean {
  return (
    (criticals.doubles === true && isDoubles(natural)) ||
    (criticals.conditionalOn?.includes(natural) ?? false)
  );
}

/** Whether a natural falls in any of the inclusive [min, max] ranges */
export function inRanges(natural: number, ranges: [number, number][] | undefined): boolean {
  return ranges?.some(([min, max]) => natural >= min && natural <= max) ?? false;
}

/**
 * Convert outcome to legacy success boolean (for backwards compatibility)
 */
export function outcomeToSuccess(outcome: OutcomeType): boolean {
  return isSuccessful(outcome);
}

/**
 * Convert outcome to legacy hit boolean (for combat backwards compatibility)
 * Note: partial is NOT a hit in legacy terms
 */
export function outcomeToHit(outcome: OutcomeType): boolean {
  return isSuccessful(outcome);
}

/**
 * Check if outcome should tick a clock (partial or worse)
 * Per design decision: partial success also ticks threat clocks
 */
export function outcomeShouldTickClock(outcome: OutcomeType): boolean {
  return isPartialOrWorse(outcome);
}

/**
 * A criticals config without the test die's percentile rules (doubles,
 * conditional criticals, always-fail/succeed bands), for rolls on another
 * die: only the unconditional `successOn` / `failureOn` remain.
 */
export function unconditionalCriticals(criticals: CriticalsConfig): CriticalsConfig {
  const { doubles: _d, conditionalOn: _c, alwaysFail: _f, alwaysSucceed: _s, ...rest } = criticals;
  return rest;
}
