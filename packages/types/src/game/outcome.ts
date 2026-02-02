/**
 * Three-tier outcome types for FitD/PbtA-style resolution
 */

/**
 * Five-level outcome for test and combat resolution
 *
 * - critical_success: Exceptional result, bonus effects
 * - success: Full success, intended effect achieved
 * - partial: Success with complication ("yes, but...")
 * - failure: Failed, consequence follows
 * - critical_failure: Catastrophic failure
 */
export type OutcomeType =
  | "critical_success"
  | "success"
  | "partial"
  | "failure"
  | "critical_failure";

/**
 * FitD-style position representing risk level
 *
 * - controlled: Safe approach, fallback ready, minor consequences
 * - risky: Standard stakes, moderate consequences
 * - desperate: High danger, severe consequences
 */
export type Position = "controlled" | "risky" | "desperate";

/**
 * FitD-style effect level representing impact
 *
 * - limited: Minimal impact, partial progress
 * - standard: Normal impact, expected result
 * - great: Significant impact, exceptional result
 */
export type EffectLevel = "limited" | "standard" | "great";

/**
 * Thresholds for determining outcomes based on margin
 */
export interface OutcomeThresholds {
  /** Margin >= this is critical success (default: 10) */
  criticalSuccess: number;
  /** Margin >= this is success (default: 0) */
  success: number;
  /** Margin >= this is partial success (default: -4) */
  partial: number;
  // Below partial is failure
  // Critical rolls override margin-based calculation
}

/**
 * Default outcome thresholds
 * Partial range of -4 to -1 means ~20% of failures become partial
 */
export const DEFAULT_OUTCOME_THRESHOLDS: OutcomeThresholds = {
  criticalSuccess: 10,
  success: 0,
  partial: -4,
};

/**
 * Check if an outcome represents success (full or critical)
 */
export function isSuccessful(outcome: OutcomeType): boolean {
  return outcome === "critical_success" || outcome === "success";
}

/**
 * Check if an outcome is partial or worse (not full success)
 */
export function isPartialOrWorse(outcome: OutcomeType): boolean {
  return !isSuccessful(outcome);
}

/**
 * Check if an outcome allows some effect (partial or better)
 */
export function outcomeAllowsEffect(outcome: OutcomeType): boolean {
  return outcome !== "failure" && outcome !== "critical_failure";
}

/**
 * Get numeric severity of an outcome (for comparison)
 * Higher is better
 */
export function outcomeSeverity(outcome: OutcomeType): number {
  const severityMap: Record<OutcomeType, number> = {
    critical_success: 4,
    success: 3,
    partial: 2,
    failure: 1,
    critical_failure: 0,
  };
  return severityMap[outcome];
}
