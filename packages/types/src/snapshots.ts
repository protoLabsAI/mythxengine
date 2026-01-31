/**
 * Game Snapshot Types
 *
 * Shared type definitions for frontend display and agent state synchronization.
 * These types represent denormalized game state snapshots used for UI rendering
 * and state synchronization between the agent and frontend.
 */

/**
 * Compact character representation for frontend display
 */
export interface CharacterSnapshot {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  conditions: string[];
  isPlayer: boolean;
}

/**
 * Combat state snapshot for frontend display
 */
export interface CombatSnapshot {
  active: boolean;
  round: number;
  currentTurnId: string | null;
  combatants: Array<{
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    initiative: number;
    isEnemy: boolean;
  }>;
}

/**
 * Time state snapshot
 */
export interface TimeSnapshot {
  day: number;
  hour: number;
  minute: number;
  formatted: string;
}

/**
 * Denormalized game state for frontend sync
 * Updated after each agent execution
 */
export interface GameSnapshot {
  sessionId: string;
  worldPackId: string | null;
  characters: CharacterSnapshot[];
  combat: CombatSnapshot | null;
  time: TimeSnapshot;
  lastUpdated: string;
}
