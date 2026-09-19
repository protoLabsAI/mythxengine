/**
 * Resolution exports
 */

export { resolveTest, type TestOptions } from "./test.js";
export { resolveAttack, type AttackOptions } from "./combat.js";
export { calculateDamage, calculateHealing, type DamageResult } from "./damage.js";

// Health and Wounds
export {
  applyHealthDamage,
  applyWounds,
  ensureWoundTrack,
  rollWound,
  type HealthDamage,
  type HealthTarget,
  type WoundRoll,
} from "./health.js";
export { rollInitiative, rollInitiativeDetailed } from "./initiative.js";

// Three-tier outcome system
export {
  determineOutcome,
  determineOutcomeFromConfig,
  isDoubles,
  isConditionalCritical,
  inRanges,
  unconditionalCriticals,
  outcomeToSuccess,
  outcomeToHit,
  outcomeShouldTickClock,
  isSuccessful,
  isPartialOrWorse,
  outcomeAllowsEffect,
  outcomeSeverity,
  DEFAULT_OUTCOME_THRESHOLDS,
} from "./outcome.js";

// Stress mechanics
export {
  pushRoll,
  resistConsequence,
  recoverStress,
  executeFlashback,
  ensureStressTracker,
  canAffordStress,
  changeStress,
  changeStressMinimum,
  stressFormulaValues,
  trackerFormulaValues,
  type StressChange,
  type StressMinimumChange,
  type PushResult,
  type ResistResult,
  type RecoveryResult,
  type FlashbackResult,
  type PushOptions,
  type ResistOptions,
  type RecoveryOptions,
  type FlashbackOptions,
  type ConsequenceSeverity,
} from "./stress.js";
