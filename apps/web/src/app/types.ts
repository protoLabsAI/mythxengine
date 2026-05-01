/**
 * Frontend Types for RPG Agent State
 *
 * These types mirror the agent state for frontend display.
 * Snapshot types are imported from the shared @mythxengine/types package.
 */

// Import and re-export shared snapshot types
import type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
} from "@mythxengine/types";

export type { CharacterSnapshot, CombatSnapshot, TimeSnapshot, GameSnapshot };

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
