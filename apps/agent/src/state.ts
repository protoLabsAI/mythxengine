/**
 * RPG Agent State Definition
 *
 * CopilotKit-compatible state annotation for the RPG deep agent.
 */

import { Annotation } from "@langchain/langgraph";
import { CopilotKitPropertiesAnnotation } from "./copilotkit.js";

// ============================================================================
// Game Snapshot Types (synced to frontend)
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

// ============================================================================
// Conversation History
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
// Pending Interrupt
// ============================================================================

/**
 * Human-in-the-loop interrupt state
 */
export interface PendingInterrupt {
  type: "character_creation" | "death_choice" | "confirmation";
  prompt: string;
  options?: string[];
  data?: Record<string, unknown>;
}

// ============================================================================
// Agent State Annotation
// ============================================================================

/**
 * RPG Agent State extending CopilotKit state
 *
 * The CopilotKitStateAnnotation provides:
 * - messages: BaseMessage[] - conversation history
 * - copilotkit: { actions: ... } - frontend actions
 */
export const RPGAgentStateAnnotation = Annotation.Root({
  ...CopilotKitPropertiesAnnotation.spec,

  // Session identification
  sessionId: Annotation<string | null>({
    reducer: (_, val) => val,
    default: () => null,
  }),

  worldPackId: Annotation<string | null>({
    reducer: (_, val) => val,
    default: () => null,
  }),

  // Denormalized game state for frontend display
  gameSnapshot: Annotation<GameSnapshot | null>({
    reducer: (_, val) => val,
    default: () => null,
  }),

  // Human-in-the-loop interrupts
  pendingInterrupt: Annotation<PendingInterrupt | null>({
    reducer: (_, val) => val,
    default: () => null,
  }),

  // Agent initialization flag
  initialized: Annotation<boolean>({
    reducer: (_, val) => val,
    default: () => false,
  }),
});

export type RPGAgentState = typeof RPGAgentStateAnnotation.State;
