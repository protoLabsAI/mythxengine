/**
 * Combat types
 */

import type { DiceResult, RollAdvantageState } from "./dice.js";

/**
 * Combat state when combat is active
 */
export interface CombatState {
  active: boolean;
  round: number;
  /** Character/enemy IDs in initiative order */
  turnOrder: string[];
  /** ID of current actor */
  currentTurnId: string;
  /** Index in turn order */
  turnIndex: number;
}

/**
 * Result of an initiative roll
 */
export interface InitiativeResult {
  characterId: string;
  roll: DiceResult;
  total: number;
}

/**
 * Damage modification due to resistance/vulnerability
 */
export interface DamageModification {
  originalDamage: number;
  finalDamage: number;
  reason: "resistance" | "vulnerability";
  damageType: string;
}

/**
 * Result of an attack
 */
export interface AttackResult {
  hit: boolean;
  roll: DiceResult;
  damage?: number;
  critical?: "hit" | "miss";
  defenderHpRemaining?: number;
  /** The advantage state used for this attack */
  advantageState: RollAdvantageState;
  /** Damage modification info if resistance/vulnerability applied */
  damageModification?: DamageModification;
}

/**
 * Result of a defense action
 */
export interface DefenseResult {
  bonus: number;
  duration: number;
}
