"use client";

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  useEffect,
  type ReactNode,
} from "react";
import { useEventBusContext, type EventBusHandler } from "./EventBusContext";
import { useGameState } from "./GameStateContext";
import type {
  StageType,
  StageContent,
  StageHistoryEntry,
  StageChangeEvent,
} from "@/components/stage/types";

// ============================================================================
// Types
// ============================================================================

/**
 * Stage state shape
 */
export interface StageState {
  /** Current active stage */
  currentStage: StageType;
  /** Content for the current stage */
  content: StageContent | null;
  /** History stack for back navigation */
  history: StageHistoryEntry[];
  /** Maximum history entries to keep */
  maxHistory: number;
}

/**
 * Context value exposed to consumers
 */
export interface StageContextValue {
  /** Current stage state */
  state: StageState;
  /** Set the current stage with optional content */
  setStage: (stage: StageType, content?: StageContent) => void;
  /** Go back to the previous stage */
  goBack: () => void;
  /** Whether back navigation is available */
  canGoBack: boolean;
  /** Clear history and reset to welcome */
  reset: () => void;
}

// ============================================================================
// Reducer
// ============================================================================

type StageAction =
  | { type: "SET_STAGE"; stage: StageType; content: StageContent | null; pushHistory: boolean }
  | { type: "GO_BACK" }
  | { type: "RESET" };

const initialState: StageState = {
  currentStage: "welcome",
  content: null,
  history: [],
  maxHistory: 50,
};

function stageReducer(state: StageState, action: StageAction): StageState {
  switch (action.type) {
    case "SET_STAGE": {
      const newHistory = action.pushHistory
        ? [
            ...state.history,
            {
              stage: state.currentStage,
              content: state.content,
              timestamp: Date.now(),
            },
          ].slice(-state.maxHistory)
        : state.history;

      return {
        ...state,
        currentStage: action.stage,
        content: action.content,
        history: newHistory,
      };
    }

    case "GO_BACK": {
      if (state.history.length === 0) {
        return state;
      }

      const newHistory = [...state.history];
      const previous = newHistory.pop();

      if (!previous) {
        return state;
      }

      return {
        ...state,
        currentStage: previous.stage,
        content: previous.content,
        history: newHistory,
      };
    }

    case "RESET": {
      return {
        ...initialState,
        maxHistory: state.maxHistory,
      };
    }

    default:
      return state;
  }
}

// ============================================================================
// Context
// ============================================================================

const StageContext = createContext<StageContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface StageProviderProps {
  children: ReactNode;
  /** Initial stage (default: "welcome") */
  initialStage?: StageType;
  /** Maximum history entries (default: 50) */
  maxHistory?: number;
}

/**
 * StageProvider - Manages stage state and listens for STAGE_CHANGE events
 *
 * Automatically switches to combat stage when combat becomes active.
 * Listens for STAGE_CHANGE events from the EventBus to allow GM agent control.
 *
 * @example
 * ```tsx
 * <StageProvider>
 *   <MainStage />
 * </StageProvider>
 * ```
 */
export function StageProvider({
  children,
  initialStage = "welcome",
  maxHistory = 50,
}: StageProviderProps) {
  const [state, dispatch] = useReducer(stageReducer, {
    ...initialState,
    currentStage: initialStage,
    maxHistory,
  });

  const { subscribe } = useEventBusContext();
  const { state: gameState } = useGameState();

  // Set stage with optional content
  const setStage = useCallback(
    (stage: StageType, content?: StageContent) => {
      dispatch({
        type: "SET_STAGE",
        stage,
        content: content ?? null,
        pushHistory: true,
      });
    },
    []
  );

  // Go back to previous stage
  const goBack = useCallback(() => {
    dispatch({ type: "GO_BACK" });
  }, []);

  // Reset to welcome
  const reset = useCallback(() => {
    dispatch({ type: "RESET" });
  }, []);

  // Subscribe to STAGE_CHANGE events from local EventBus (UI-triggered)
  useEffect(() => {
    const handler: EventBusHandler<StageChangeEvent> = (event) => {
      if (event.type === "STAGE_CHANGE") {
        const { stage, content, pushHistory = true } = event.payload;
        dispatch({
          type: "SET_STAGE",
          stage,
          content: content ?? null,
          pushHistory,
        });
      }
    };

    const unsubscribe = subscribe("game", handler);
    return unsubscribe;
  }, [subscribe]);

  // Subscribe to STAGE_CHANGED events from backend (agent tool via WebSocket)
  useEffect(() => {
    const handler: EventBusHandler<StageChangeEvent> = (event) => {
      if (event.type === "STAGE_CHANGED") {
        const { stage, content, pushHistory = true } = event.payload;
        dispatch({
          type: "SET_STAGE",
          stage,
          content: (content as StageContent) ?? null,
          pushHistory,
        });
      }
    };

    // Wildcard match: session:*:state captures all state events for any session
    const unsubscribe = subscribe("session:*:state", handler);
    return unsubscribe;
  }, [subscribe]);

  // Auto-switch to combat stage when combat becomes active
  useEffect(() => {
    if (gameState.combat?.active && state.currentStage !== "combat") {
      dispatch({
        type: "SET_STAGE",
        stage: "combat",
        content: { type: "combat", data: undefined },
        pushHistory: true,
      });
    }
  }, [gameState.combat?.active, state.currentStage]);

  // Auto-return from combat when combat ends
  useEffect(() => {
    if (!gameState.combat?.active && state.currentStage === "combat") {
      // Go back if we have history, otherwise go to narrative
      if (state.history.length > 0) {
        dispatch({ type: "GO_BACK" });
      } else {
        dispatch({
          type: "SET_STAGE",
          stage: "narrative",
          content: { type: "narrative", data: { text: "The battle has ended." } },
          pushHistory: false,
        });
      }
    }
  }, [gameState.combat?.active, state.currentStage, state.history.length]);

  const value: StageContextValue = {
    state,
    setStage,
    goBack,
    canGoBack: state.history.length > 0,
    reset,
  };

  return (
    <StageContext.Provider value={value}>
      {children}
    </StageContext.Provider>
  );
}

// ============================================================================
// Hooks
// ============================================================================

/**
 * Hook to access stage context
 * @throws if used outside of StageProvider
 */
export function useStage(): StageContextValue {
  const context = useContext(StageContext);
  if (!context) {
    throw new Error("useStage must be used within a StageProvider");
  }
  return context;
}

/**
 * Hook to get just the current stage type
 */
export function useCurrentStage(): StageType {
  const { state } = useStage();
  return state.currentStage;
}

/**
 * Hook to get stage content with type narrowing
 */
export function useStageContent<T extends StageType>(
  expectedType: T
): Extract<StageContent, { type: T }> | null {
  const { state } = useStage();
  if (state.content?.type === expectedType) {
    return state.content as Extract<StageContent, { type: T }>;
  }
  return null;
}
