/**
 * Frontend Types for RPG Agent State
 *
 * These types mirror the agent state for frontend display.
 * They are kept separate to avoid importing from the agent package.
 */

// ============================================================================
// Game Snapshot Types
// ============================================================================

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
 */
export interface GameSnapshot {
  sessionId: string;
  worldPackId: string | null;
  characters: CharacterSnapshot[];
  combat: CombatSnapshot | null;
  time: TimeSnapshot;
  lastUpdated: string;
}

// ============================================================================
// Conversation Types
// ============================================================================

/**
 * A single entry in the narrative conversation
 */
export interface ConversationEntry {
  id: string;
  role: "gm" | "player" | "system";
  content: string;
  timestamp: string;
  metadata?: {
    diceRoll?: {
      expression: string;
      total: number;
      breakdown?: string;
    };
    characterAction?: {
      characterId: string;
      action: string;
    };
  };
}

// ============================================================================
// Agent State Type
// ============================================================================

/**
 * The full agent state as seen from the frontend
 */
export interface RPGAgentState {
  sessionId: string | null;
  worldPackId: string | null;
  gameSnapshot: GameSnapshot | null;
  initialized: boolean;
}

// ============================================================================
// UI Component Types
// ============================================================================

/**
 * Props for dice roll display
 */
export interface DiceRollProps {
  expression: string;
  total: number;
  breakdown?: string;
}

/**
 * Props for character card
 */
export interface CharacterCardProps {
  character: CharacterSnapshot;
  isCurrentTurn?: boolean;
  onClick?: () => void;
}

/**
 * Props for combat tracker
 */
export interface CombatTrackerProps {
  combat: CombatSnapshot;
  onNextTurn?: () => void;
}

/**
 * Theme colors for the UI
 */
export const THEME = {
  primary: "#8b5cf6", // Purple
  secondary: "#6366f1", // Indigo
  accent: "#f59e0b", // Amber
  danger: "#ef4444", // Red
  success: "#22c55e", // Green
  background: "#1f2937", // Gray 800
  surface: "#374151", // Gray 700
  text: "#f9fafb", // Gray 50
  textMuted: "#9ca3af", // Gray 400
} as const;
