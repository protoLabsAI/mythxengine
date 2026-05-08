"use client";

import { createContext, useContext, useReducer, useCallback, useEffect, ReactNode } from "react";
import type {
  GameSnapshot,
  CharacterSnapshot,
  CombatSnapshot,
  DeadlineSnapshot,
  TimeSnapshot,
} from "@mythxengine/types";

// ============================================================================
// Types
// ============================================================================

/**
 * Play mode for the session
 */
export type PlayMode = "interactive" | "auto";

/**
 * Control mode for human-AI collaboration
 */
export type ControlMode = "manual" | "assist" | "auto";

/**
 * AI persona for auto mode
 */
export interface AIPersona {
  name: string;
  description: string;
  traits: string[];
  playStyle: "cautious" | "balanced" | "aggressive" | "chaotic";
}

/**
 * Participant settings for a session member
 */
export interface ParticipantSettings {
  /** Unique participant ID */
  participantId: string;
  /** Role in the session */
  role: "gm" | "player";
  /** Control mode for this participant */
  controlMode: ControlMode;
  /** Character ID if player role */
  characterId?: string;
  /** AI persona for auto mode */
  aiPersona?: AIPersona;
}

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
 * Connection role for state filtering
 */
export type StateRole = "gm" | "player" | "shared";

/**
 * GM-only state (secrets, hidden NPCs, upcoming events)
 */
export interface GMState {
  secretNotes: string[];
  hiddenNPCs: CharacterSnapshot[];
  upcomingEvents: Array<{ id: string; name: string; trigger: string }>;
  hiddenClocks: Clock[];
}

/**
 * Player-specific private state
 */
export interface PlayerPrivateState {
  privateInventory: Array<{ id: string; name: string; secret?: string }>;
  secretGoals: string[];
  personalNotes: string[];
}

/**
 * Scene image state for the current scene
 */
export interface SceneImageState {
  imageUrl: string;
  caption?: string;
  entityName?: string;
}

/**
 * Character portrait state
 */
export interface CharacterPortraitState {
  imageUrl: string;
  caption?: string;
  entityName?: string;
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
  /**
   * Active deadlines projected from `state.deadlines`, with
   * `minutesRemaining` pre-computed against the snapshot's `time`.
   * Empty when none. Drives DeadlineTracker in the HUD.
   */
  deadlines: DeadlineSnapshot[];
  clocks: Clock[];
  participants: ParticipantSettings[];
  lastUpdated: string | null;
  isLoading: boolean;
  error: string | null;
  /** Play mode: "interactive" prompts the player, "auto" plays autonomously */
  playMode: PlayMode;
  /**
   * Id of the location the party is currently at. Drives the persistent
   * scene panel — looked up against the active world pack to show the
   * pack-bundled location image, name, and description without parsing
   * the message stream. Null until a session emits its first snapshot.
   */
  currentLocationId: string | null;
  /** Current scene image (set by game loop or showSceneImage tool) */
  currentSceneImage: SceneImageState | null;
  /** Current character portrait (set by game loop or showPortrait tool) */
  currentPortrait: CharacterPortraitState | null;
  // Role-filtered state partitions
  gm?: GMState;
  playerPrivate?: PlayerPrivateState;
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
  | { type: "UPDATE_CHARACTER_HP"; payload: { characterId: string; hp: number } }
  | {
      type: "UPDATE_CHARACTER_STRESS";
      payload: { characterId: string; stress: number; maxStress: number };
    }
  | { type: "UPDATE_COMBAT"; payload: CombatSnapshot | null }
  | { type: "UPDATE_TIME"; payload: TimeSnapshot }
  | { type: "SET_CLOCKS"; payload: Clock[] }
  | { type: "UPDATE_CLOCK"; payload: Clock }
  | { type: "SET_PARTICIPANTS"; payload: ParticipantSettings[] }
  | { type: "UPDATE_PARTICIPANT"; payload: ParticipantSettings }
  | { type: "ADD_PARTICIPANT"; payload: ParticipantSettings }
  | { type: "REMOVE_PARTICIPANT"; payload: string }
  | { type: "SET_PLAY_MODE"; payload: PlayMode }
  | { type: "SET_SCENE_IMAGE"; payload: SceneImageState | null }
  | { type: "SET_PORTRAIT"; payload: CharacterPortraitState | null }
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
  /**
   * Get the "primary" character for this client.
   * - For player connections: the character whose id matches actorId
   * - For GM/shared connections: the first player character, or undefined
   * Used by CharacterBar to render the client's own character as primary.
   */
  getPrimaryCharacter: () => CharacterSnapshot | undefined;
  // Participant management
  getParticipant: (id: string) => ParticipantSettings | undefined;
  updateParticipant: (
    id: string,
    updates: Partial<Omit<ParticipantSettings, "participantId">>
  ) => void;
  setControlMode: (participantId: string, mode: ControlMode) => void;
  setPlayMode: (mode: PlayMode) => void;
  setSceneImage: (image: SceneImageState | null) => void;
  setPortrait: (portrait: CharacterPortraitState | null) => void;
  // Role-based access
  role: StateRole;
  actorId?: string;
  isGM: boolean;
  canSeeGMState: boolean;
}

// ============================================================================
// State Filtering Utilities
// ============================================================================

/**
 * Filter state based on role
 * - GM sees everything
 * - Player sees public + their own private state
 * - Shared sees only public state
 */
export function getVisibleState(
  fullState: GameState,
  role: StateRole,
  _actorId?: string
): GameState {
  // GM sees everything
  if (role === "gm") {
    return fullState;
  }

  // Player sees public state + their own private state
  if (role === "player") {
    return {
      ...fullState,
      // Remove GM-only state
      gm: undefined,
      // Keep player private state only if it matches actorId
      // (Server should only send relevant private state anyway)
      playerPrivate: fullState.playerPrivate,
      // Filter out hidden NPCs from characters list
      characters: fullState.characters.filter((c) => {
        // If character is in hiddenNPCs, only show to GM
        const isHidden = fullState.gm?.hiddenNPCs.some((h) => h.id === c.id);
        return !isHidden;
      }),
      // Filter out hidden clocks
      clocks: fullState.clocks.filter((c) => {
        const isHidden = fullState.gm?.hiddenClocks?.some((h) => h.id === c.id);
        return !isHidden;
      }),
    };
  }

  // Shared/spectator sees only public state
  return {
    ...fullState,
    gm: undefined,
    playerPrivate: undefined,
    // Filter out hidden content
    characters: fullState.characters.filter((c) => {
      const isHidden = fullState.gm?.hiddenNPCs.some((h) => h.id === c.id);
      return !isHidden;
    }),
    clocks: fullState.clocks.filter((c) => {
      const isHidden = fullState.gm?.hiddenClocks?.some((h) => h.id === c.id);
      return !isHidden;
    }),
  };
}

// ============================================================================
// Initial State
// ============================================================================

const createInitialState = (sessionId: string): GameState => ({
  sessionId,
  worldPackId: null,
  currentLocationId: null,
  characters: [],
  combat: null,
  time: {
    day: 1,
    hour: 8,
    minute: 0,
    formatted: "Day 1, 08:00",
  },
  deadlines: [],
  clocks: [],
  participants: [
    // Default GM participant (manual mode)
    {
      participantId: "gm",
      role: "gm",
      controlMode: "manual",
    },
  ],
  lastUpdated: null,
  isLoading: false,
  error: null,
  playMode: "interactive",
  currentSceneImage: null,
  currentPortrait: null,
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
        currentLocationId: action.payload.currentLocationId ?? null,
        characters: action.payload.characters,
        combat: action.payload.combat,
        time: action.payload.time,
        deadlines: action.payload.deadlines ?? [],
        // Snapshot clocks replace whatever in-flight UPDATE_CLOCK
        // entries we'd accumulated. The snapshot is the canonical
        // server-side view; merging would risk leaving stale ticks
        // around after an end_clock or pause.
        clocks: (action.payload.clocks ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          segments: c.segments,
          filled: c.filled,
          type: c.type,
        })),
        lastUpdated: action.payload.lastUpdated,
        isLoading: false,
        error: null,
      };

    case "UPDATE_CHARACTERS":
      return { ...state, characters: action.payload };

    case "UPDATE_CHARACTER":
      // Merge, don't replace. The CHARACTER_UPDATED event payload is
      // intentionally a partial snapshot (id/name/hp/conditions/stress/
      // isPlayer) emitted by every state-mutating tool; replacing the
      // existing character with that thin payload would silently strip
      // unrelated fields (inventory, trauma, flags, level, traits,
      // etc.) until the next full /api/sessions refetch. Spread the
      // incoming patch over the prior value so domain mutations only
      // touch the fields they actually carry.
      // See docs/audits/chat-flow-audit.md §2.2.
      return {
        ...state,
        characters: state.characters.map((c) =>
          c.id === action.payload.id ? { ...c, ...action.payload } : c
        ),
      };

    case "UPDATE_CHARACTER_HP":
      return {
        ...state,
        characters: state.characters.map((c) =>
          c.id === action.payload.characterId ? { ...c, hp: action.payload.hp } : c
        ),
      };

    case "UPDATE_CHARACTER_STRESS":
      return {
        ...state,
        characters: state.characters.map((c) =>
          c.id === action.payload.characterId
            ? {
                ...c,
                stress: {
                  current: action.payload.stress,
                  max: action.payload.maxStress,
                },
              }
            : c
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
        clocks: state.clocks.map((c) => (c.id === action.payload.id ? action.payload : c)),
      };

    case "SET_PARTICIPANTS":
      return { ...state, participants: action.payload };

    case "UPDATE_PARTICIPANT":
      return {
        ...state,
        participants: state.participants.map((p) =>
          p.participantId === action.payload.participantId ? action.payload : p
        ),
      };

    case "ADD_PARTICIPANT":
      return {
        ...state,
        participants: [...state.participants, action.payload],
      };

    case "REMOVE_PARTICIPANT":
      return {
        ...state,
        participants: state.participants.filter((p) => p.participantId !== action.payload),
      };

    case "SET_PLAY_MODE":
      return { ...state, playMode: action.payload };

    case "SET_SCENE_IMAGE":
      return { ...state, currentSceneImage: action.payload };

    case "SET_PORTRAIT":
      return { ...state, currentPortrait: action.payload };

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
  /** Connection role for state filtering (default: "shared") */
  role?: StateRole;
  /** Actor ID for player-specific state access */
  actorId?: string;
}

export function GameStateProvider({
  children,
  sessionId,
  initialSnapshot,
  role = "shared",
  actorId,
}: GameStateProviderProps) {
  const [state, dispatch] = useReducer(gameStateReducer, sessionId, (sid) => {
    const initial = createInitialState(sid);
    if (initialSnapshot) {
      return {
        ...initial,
        worldPackId: initialSnapshot.worldPackId,
        currentLocationId: initialSnapshot.currentLocationId ?? null,
        characters: initialSnapshot.characters,
        combat: initialSnapshot.combat,
        time: initialSnapshot.time,
        deadlines: initialSnapshot.deadlines ?? [],
        clocks: (initialSnapshot.clocks ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          segments: c.segments,
          filled: c.filled,
          type: c.type,
        })),
        lastUpdated: initialSnapshot.lastUpdated,
      };
    }
    // No initial snapshot - start with isLoading: true since we'll auto-fetch
    return { ...initial, isLoading: true };
  });

  /**
   * Fetch fresh state from the server with role-based filtering
   */
  const refreshState = useCallback(async () => {
    dispatch({ type: "SET_LOADING", payload: true });
    try {
      // Include role and actorId in the request for server-side filtering
      const params = new URLSearchParams({ role });
      if (actorId) {
        params.set("actorId", actorId);
      }
      const response = await fetch(`/api/sessions/${sessionId}?${params.toString()}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch session: ${response.statusText}`);
      }
      const data = await response.json();
      if (data.gameSnapshot) {
        dispatch({ type: "SET_SNAPSHOT", payload: data.gameSnapshot });
      }
      if (data.playMode !== undefined) {
        dispatch({ type: "SET_PLAY_MODE", payload: data.playMode });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      dispatch({ type: "SET_ERROR", payload: message });
      console.error("[GameStateContext] Failed to refresh state:", error);
    }
  }, [sessionId, role, actorId]);

  /**
   * Auto-load session data on mount if no initialSnapshot provided
   */
  useEffect(() => {
    if (!initialSnapshot) {
      refreshState();
    }
  }, [initialSnapshot, refreshState]);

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

  /**
   * Get the primary character for this client connection.
   *
   * For player connections, the primary character is the one whose id
   * matches the actorId prop — this ensures each player sees their own
   * character rendered as primary in CharacterBar and other UI elements.
   *
   * For GM/shared connections the primary character is the first player
   * character in the list (a sensible default for the shared display).
   */
  const getPrimaryCharacter = useCallback(() => {
    if (role === "player" && actorId) {
      return state.characters.find((c) => c.id === actorId);
    }
    // For GM or shared: first player character, if any
    return state.characters.find((c) => c.isPlayer);
  }, [role, actorId, state.characters]);

  /**
   * Get a participant by ID
   */
  const getParticipant = useCallback(
    (id: string) => state.participants.find((p) => p.participantId === id),
    [state.participants]
  );

  /**
   * Update a participant's settings
   */
  const updateParticipant = useCallback(
    (id: string, updates: Partial<Omit<ParticipantSettings, "participantId">>) => {
      const existing = state.participants.find((p) => p.participantId === id);
      if (existing) {
        dispatch({
          type: "UPDATE_PARTICIPANT",
          payload: { ...existing, ...updates },
        });
      }
    },
    [state.participants]
  );

  /**
   * Set control mode for a participant
   */
  const setControlMode = useCallback(
    (participantId: string, mode: ControlMode) => {
      updateParticipant(participantId, { controlMode: mode });
    },
    [updateParticipant]
  );

  /**
   * Set the play mode for the session
   */
  const setPlayMode = useCallback((mode: PlayMode) => {
    dispatch({ type: "SET_PLAY_MODE", payload: mode });
  }, []);

  /**
   * Set the current scene image (used by game loop mode)
   */
  const setSceneImage = useCallback((image: SceneImageState | null) => {
    dispatch({ type: "SET_SCENE_IMAGE", payload: image });
  }, []);

  /**
   * Set the current character portrait (used by game loop mode)
   */
  const setPortrait = useCallback((portrait: CharacterPortraitState | null) => {
    dispatch({ type: "SET_PORTRAIT", payload: portrait });
  }, []);

  // Compute visibility-filtered state for consumers
  const visibleState = getVisibleState(state, role, actorId);

  const value: GameStateContextValue = {
    state: visibleState,
    dispatch,
    refreshState,
    getCharacter,
    getCurrentTurnCharacter,
    getPrimaryCharacter,
    getParticipant,
    updateParticipant,
    setControlMode,
    setPlayMode,
    setSceneImage,
    setPortrait,
    // Role-based access
    role,
    actorId,
    isGM: role === "gm",
    canSeeGMState: role === "gm",
  };

  return <GameStateContext.Provider value={value}>{children}</GameStateContext.Provider>;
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
