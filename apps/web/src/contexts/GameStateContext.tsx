"use client";

import {
  createContext,
  useContext,
  useReducer,
  useCallback,
  ReactNode,
} from "react";
import type {
  GameSnapshot,
  CharacterSnapshot,
  CombatSnapshot,
  TimeSnapshot,
} from "@rpg-mcp/types";

// ============================================================================
// Types
// ============================================================================

/**
 * Clock for tracking countdowns/progress
 */
export interface Clock {
  id: string;
  name: string;
  segments: number;
  filled: number;
  type: "countdown" | "progress";
}

/**
 * Full game state managed by this context
 */
export interface GameState {
  sessionId: string;
  worldPackId: string | null;
  characters: CharacterSnapshot[];
  combat: CombatSnapshot | null;
  time: TimeSnapshot;
  clocks: Clock[];
  lastUpdated: string | null;
  isLoading: boolean;
  error: string | null;
}

/**
 * Actions for state reducer
 */
type GameStateAction =
  | { type: "SET_LOADING"; payload: boolean }
  | { type: "SET_ERROR"; payload: string | null }
  | { type: "SET_SNAPSHOT"; payload: GameSnapshot }
  | { type: "UPDATE_CHARACTERS"; payload: CharacterSnapshot[] }
  | { type: "UPDATE_CHARACTER"; payload: CharacterSnapshot }
  | { type: "UPDATE_COMBAT"; payload: CombatSnapshot | null }
  | { type: "UPDATE_TIME"; payload: TimeSnapshot }
  | { type: "SET_CLOCKS"; payload: Clock[] }
  | { type: "UPDATE_CLOCK"; payload: Clock }
  | { type: "RESET" };

/**
 * Context value exposed to consumers
 */
export interface GameStateContextValue {
  state: GameState;
  dispatch: React.Dispatch<GameStateAction>;
  refreshState: () => Promise<void>;
  getCharacter: (id: string) => CharacterSnapshot | undefined;
  getCurrentTurnCharacter: () => CharacterSnapshot | undefined;
}

// ============================================================================
// Initial State
// ============================================================================

const createInitialState = (sessionId: string): GameState => ({
  sessionId,
  worldPackId: null,
  characters: [],
  combat: null,
  time: {
    day: 1,
    hour: 8,
    minute: 0,
    formatted: "Day 1, 08:00",
  },
  clocks: [],
  lastUpdated: null,
  isLoading: false,
  error: null,
});

// ============================================================================
// Reducer
// ============================================================================

function gameStateReducer(state: GameState, action: GameStateAction): GameState {
  switch (action.type) {
    case "SET_LOADING":
      return { ...state, isLoading: action.payload };

    case "SET_ERROR":
      return { ...state, error: action.payload, isLoading: false };

    case "SET_SNAPSHOT":
      return {
        ...state,
        worldPackId: action.payload.worldPackId,
        characters: action.payload.characters,
        combat: action.payload.combat,
        time: action.payload.time,
        lastUpdated: action.payload.lastUpdated,
        isLoading: false,
        error: null,
      };

    case "UPDATE_CHARACTERS":
      return { ...state, characters: action.payload };

    case "UPDATE_CHARACTER":
      return {
        ...state,
        characters: state.characters.map((c) =>
          c.id === action.payload.id ? action.payload : c
        ),
      };

    case "UPDATE_COMBAT":
      return { ...state, combat: action.payload };

    case "UPDATE_TIME":
      return { ...state, time: action.payload };

    case "SET_CLOCKS":
      return { ...state, clocks: action.payload };

    case "UPDATE_CLOCK":
      return {
        ...state,
        clocks: state.clocks.map((c) =>
          c.id === action.payload.id ? action.payload : c
        ),
      };

    case "RESET":
      return createInitialState(state.sessionId);

    default:
      return state;
  }
}

// ============================================================================
// Context
// ============================================================================

const GameStateContext = createContext<GameStateContextValue | null>(null);

// ============================================================================
// Provider
// ============================================================================

interface GameStateProviderProps {
  children: ReactNode;
  sessionId: string;
  initialSnapshot?: GameSnapshot;
}

export function GameStateProvider({
  children,
  sessionId,
  initialSnapshot,
}: GameStateProviderProps) {
  const [state, dispatch] = useReducer(
    gameStateReducer,
    sessionId,
    (sid) => {
      const initial = createInitialState(sid);
      if (initialSnapshot) {
        return {
          ...initial,
          worldPackId: initialSnapshot.worldPackId,
          characters: initialSnapshot.characters,
          combat: initialSnapshot.combat,
          time: initialSnapshot.time,
          lastUpdated: initialSnapshot.lastUpdated,
        };
      }
      return initial;
    }
  );

  /**
   * Fetch fresh state from the server
   */
  const refreshState = useCallback(async () => {
    dispatch({ type: "SET_LOADING", payload: true });
    try {
      const response = await fetch(`/api/sessions/${sessionId}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch session: ${response.statusText}`);
      }
      const data = await response.json();
      if (data.gameSnapshot) {
        dispatch({ type: "SET_SNAPSHOT", payload: data.gameSnapshot });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      dispatch({ type: "SET_ERROR", payload: message });
      console.error("[GameStateContext] Failed to refresh state:", error);
    }
  }, [sessionId]);

  /**
   * Get a character by ID
   */
  const getCharacter = useCallback(
    (id: string) => state.characters.find((c) => c.id === id),
    [state.characters]
  );

  /**
   * Get the character whose turn it is in combat
   */
  const getCurrentTurnCharacter = useCallback(() => {
    if (!state.combat?.active || !state.combat.currentTurnId) {
      return undefined;
    }
    return state.characters.find((c) => c.id === state.combat?.currentTurnId);
  }, [state.combat, state.characters]);

  const value: GameStateContextValue = {
    state,
    dispatch,
    refreshState,
    getCharacter,
    getCurrentTurnCharacter,
  };

  return (
    <GameStateContext.Provider value={value}>
      {children}
    </GameStateContext.Provider>
  );
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook to access game state context
 * @throws if used outside of GameStateProvider
 */
export function useGameState(): GameStateContextValue {
  const context = useContext(GameStateContext);
  if (!context) {
    throw new Error("useGameState must be used within a GameStateProvider");
  }
  return context;
}

/**
 * Hook to access just the game state (without dispatch)
 * Useful for display-only components
 */
export function useGameStateValue(): GameState {
  return useGameState().state;
}
