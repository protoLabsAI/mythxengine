/**
 * RPG Agent State Definition
 *
 * CopilotKit-compatible state annotation for the RPG deep agent.
 * Imports shared types from @rpg-mcp/types for consistency.
 */

import { Annotation, MessagesAnnotation } from "@langchain/langgraph";
import type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
  GameEventForSync,
} from "@rpg-mcp/types";

// Re-export snapshot types for convenience
export type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
  GameEventForSync,
};

// ============================================================================
// CopilotKit Types (local implementation to avoid SDK type issues)
// ============================================================================

/**
 * CopilotKit action definition
 */
export interface CopilotKitAction {
  name: string;
  description?: string;
  parameters?: unknown[];
}

/**
 * CopilotKit context item
 */
export interface CopilotKitContextItem {
  description: string;
  value: string;
}

/**
 * CopilotKit properties annotation - actions and context from frontend
 */
export const CopilotKitPropertiesAnnotation = Annotation.Root({
  ...MessagesAnnotation.spec,
  copilotkit: Annotation<{
    actions: CopilotKitAction[];
    context: CopilotKitContextItem[];
  }>({
    reducer: (_, val) => val,
    default: () => ({ actions: [], context: [] }),
  }),
});

export type CopilotKitProperties = typeof CopilotKitPropertiesAnnotation.State;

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
 * The CopilotKitPropertiesAnnotation provides:
 * - messages: BaseMessage[] - conversation history
 * - copilotkit: { actions, context } - frontend actions and context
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

  // Predictive state: current activity for frontend display
  currentActivity: Annotation<string | null>({
    reducer: (_, val) => val,
    default: () => null,
  }),

  // Pending events for frontend consumption
  // Accumulates events during agent execution, cleared after frontend processing
  pendingEvents: Annotation<GameEventForSync[]>({
    reducer: (current, incoming) => {
      // Append new events to existing ones (accumulator pattern)
      if (!incoming) return current;
      return [...(current || []), ...incoming];
    },
    default: () => [],
  }),
});

export type RPGAgentState = typeof RPGAgentStateAnnotation.State;
