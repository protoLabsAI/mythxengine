/**
 * Combat types
 */

import type { DiceResult } from "./dice.js";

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
 * Result of an attack
 */
export interface AttackResult {
  hit: boolean;
  roll: DiceResult;
  damage?: number;
  critical?: "hit" | "miss";
  defenderHpRemaining?: number;
}

/**
 * Result of a defense action
 */
export interface DefenseResult {
  bonus: number;
  duration: number;
}
