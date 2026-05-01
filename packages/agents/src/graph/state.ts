/**
 * RPG Agent State Definition
 *
 * LangGraph state annotation for the RPG deep agent.
 * Imports shared types from @mythxengine/types for consistency.
 */

import { Annotation, MessagesAnnotation } from "@langchain/langgraph";
import type {
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
  GameSnapshot,
  GameEventForSync,
} from "@mythxengine/types";

// Re-export snapshot types for convenience
export type { CharacterSnapshot, CombatSnapshot, TimeSnapshot, GameSnapshot, GameEventForSync };

// ============================================================================
// Legacy Context Types (kept for backwards compatibility with existing graphs)
// ============================================================================

/**
 * Action definition (legacy, from CopilotKit era)
 */
export interface CopilotKitAction {
  name: string;
  description?: string;
  parameters?: unknown[];
}

/**
 * Context item (legacy, from CopilotKit era)
 */
export interface CopilotKitContextItem {
  description: string;
  value: string;
}

/**
 * Legacy properties annotation - kept for backwards compatibility.
 * The `copilotkit` state key is preserved to avoid breaking existing graph schemas.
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
// Agent State Annotation
// ============================================================================

/**
 * RPG Agent State
 *
 * Extends the base annotation which provides:
 * - messages: BaseMessage[] - conversation history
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
});

export type RPGAgentState = typeof RPGAgentStateAnnotation.State;
