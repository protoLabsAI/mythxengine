/**
 * Game Loop Turn Coordination
 *
 * Utilities for turn-based enforcement within the game loop:
 * - Check whether a given player/actor is allowed to act
 * - Publish TURN_CHANGED events when the active player changes
 * - Build a TurnSnapshot from session turn state for UI consumers
 *
 * Turn tools (start_turns, advance_turn, request_player_input) are already
 * registered in the shared tool registry and executed by the game loop.
 * This module adds the enforcement and event layer on top.
 */

import { getDb, getSessionState, getSessionMeta } from "@rpg-mcp/storage";
import { getEventBus, Channels, createEvent } from "../eventBus";
import { DB_PATH } from "../../lib/data-paths";
import type { TurnState } from "@rpg-mcp/types";

// ============================================================================
// Internal types
// ============================================================================

interface RawPlayer {
  id: string;
  name: string;
  role?: string;
  controlType?: string;
  characterId?: string;
  status?: string;
  pendingAction?: {
    prompt: string;
    choices?: string[];
    context?: string;
    requestedAt: string;
  };
}

interface RawSessionState {
  players?: Record<string, RawPlayer>;
  turns?: TurnState | null;
}

// ============================================================================
// TurnSnapshot — serialisable snapshot for UI components
// ============================================================================

/**
 * A single player entry in the turn order for UI display
 */
export interface TurnOrderEntry {
  /** Player ID */
  playerId: string;
  /** Display name */
  playerName: string;
  /** Whether this player is AI-controlled */
  isAI: boolean;
  /** Linked character ID (if any) */
  characterId?: string;
  /** Whether this player is currently waiting for input */
  isWaitingForInput: boolean;
}

/**
 * Turn state snapshot published on the session state channel after each
 * turn tool execution. Consumed by TurnIndicator and TurnOrderDisplay.
 */
export interface TurnSnapshot {
  /** Whether turn coordination is active */
  active: boolean;
  /** Turn strategy */
  strategy: "round_robin" | "gm_directed" | "free_form";
  /** Current round number */
  round: number;
  /** ID of the player whose turn it is (null if none) */
  currentPlayerId: string | null;
  /** Display name of the current player */
  currentPlayerName: string | null;
  /** Ordered list of all players in the turn */
  turnOrder: TurnOrderEntry[];
  /** Whether we're waiting for human input */
  waitingForHumanInput: boolean;
  /** Pending action prompt for the current player (if awaiting input) */
  pendingPrompt?: string;
  /** Optional preset choices for the pending action */
  pendingChoices?: string[];
}

// ============================================================================
// Build TurnSnapshot from session state
// ============================================================================

/**
 * Build a TurnSnapshot from the current persisted session state.
 * Returns null if the session does not exist or turns are not active.
 */
export function buildTurnSnapshot(sessionId: string): TurnSnapshot | null {
  try {
    const db = getDb(DB_PATH);
    const meta = getSessionMeta(db, sessionId);
    const stateJson = getSessionState(db, sessionId);

    if (!meta || !stateJson) {
      return null;
    }

    const state = JSON.parse(stateJson) as RawSessionState;
    const turns = state.turns;
    const players = state.players ?? {};

    if (!turns) {
      return {
        active: false,
        strategy: "round_robin",
        round: 1,
        currentPlayerId: null,
        currentPlayerName: null,
        turnOrder: [],
        waitingForHumanInput: false,
      };
    }

    // Build turn order entries
    const turnOrder: TurnOrderEntry[] = turns.turnOrder.map((playerId) => {
      const player = players[playerId];
      return {
        playerId,
        playerName: player?.name ?? playerId,
        isAI: player?.controlType === "ai",
        characterId: player?.characterId,
        isWaitingForInput: player?.status === "waiting_for_input",
      };
    });

    const currentPlayer = turns.currentPlayerId
      ? players[turns.currentPlayerId]
      : null;

    // Collect pending action info for the current player
    const pendingAction = turns.currentPlayerId
      ? players[turns.currentPlayerId]?.pendingAction
      : undefined;

    return {
      active: true,
      strategy: turns.strategy,
      round: turns.round,
      currentPlayerId: turns.currentPlayerId,
      currentPlayerName: currentPlayer?.name ?? turns.currentPlayerId,
      turnOrder,
      waitingForHumanInput: turns.waitingForHumanInput,
      pendingPrompt: pendingAction?.prompt,
      pendingChoices: pendingAction?.choices,
    };
  } catch (err) {
    console.error(
      "[Turns] Failed to build turn snapshot for session",
      sessionId,
      err
    );
    return null;
  }
}

// ============================================================================
// Publish TURN_CHANGED event
// ============================================================================

/**
 * Publish a TURN_CHANGED event containing the current TurnSnapshot.
 *
 * Called by the game loop after turn-related tool executions
 * (start_turns, advance_turn, request_player_input) so all connected
 * clients receive an updated turn state.
 */
export function publishTurnChanged(sessionId: string): void {
  const snapshot = buildTurnSnapshot(sessionId);
  if (!snapshot) {
    console.warn(
      "[Turns] Cannot publish TURN_CHANGED — session not found:",
      sessionId
    );
    return;
  }

  const eventBus = getEventBus();
  const channel = Channels.state(sessionId);

  eventBus.publish(
    channel,
    createEvent(
      "TURN_CHANGED",
      channel,
      { turnSnapshot: snapshot },
      { type: "server" },
      sessionId
    )
  );

  console.log(
    "[Turns] Published TURN_CHANGED for session",
    sessionId,
    "— current player:",
    snapshot.currentPlayerId
  );
}

// ============================================================================
// Turn enforcement
// ============================================================================

/**
 * Result of a turn check
 */
export interface TurnCheckResult {
  /** Whether the actor is allowed to act */
  allowed: boolean;
  /** Reason for rejection (only set when allowed is false) */
  reason?: string;
  /** Current player name (for UI feedback) */
  currentPlayerName?: string | null;
}

/**
 * Check whether a given actor is allowed to submit an action.
 *
 * Rules:
 * - If turns are not active, anyone can act (backwards compatible).
 * - If turns are active, the actor must match the current player ID.
 * - AI-controlled players are never blocked (the game loop drives them).
 *
 * @param sessionId - Session to check
 * @param actorId   - The player ID submitting the action
 * @returns TurnCheckResult with allowed flag and optional rejection reason
 */
export function checkTurnAllowed(
  sessionId: string,
  actorId: string
): TurnCheckResult {
  try {
    const db = getDb(DB_PATH);
    const stateJson = getSessionState(db, sessionId);

    if (!stateJson) {
      // Session not found — allow (will fail at tool level)
      return { allowed: true };
    }

    const state = JSON.parse(stateJson) as RawSessionState;
    const turns = state.turns;

    // No turn coordination active — anyone can act
    if (!turns || !turns.currentPlayerId) {
      return { allowed: true };
    }

    // Current player name for feedback
    const currentPlayer = state.players?.[turns.currentPlayerId];
    const currentPlayerName = currentPlayer?.name ?? turns.currentPlayerId;

    // Check if this actor is the current player
    if (actorId === turns.currentPlayerId) {
      return { allowed: true, currentPlayerName };
    }

    // Check if the actor is AI-controlled — AI is always allowed
    const actorPlayer = state.players?.[actorId];
    if (actorPlayer?.controlType === "ai") {
      return { allowed: true, currentPlayerName };
    }

    // Not their turn
    return {
      allowed: false,
      reason: `It is not your turn. Waiting for ${currentPlayerName} to act.`,
      currentPlayerName,
    };
  } catch (err) {
    console.error(
      "[Turns] Failed to check turn for session",
      sessionId,
      "actor",
      actorId,
      err
    );
    // On error, allow the action (fail open to avoid blocking gameplay)
    return { allowed: true };
  }
}

// ============================================================================
// Tool name constants for turn tools
// ============================================================================

/**
 * Tool names that should trigger a TURN_CHANGED event when resolved
 */
export const TURN_TOOL_NAMES = new Set([
  "start_turns",
  "advance_turn",
  "request_player_input",
  "end_turns",
]);

/**
 * Whether a tool invocation should trigger a turn snapshot publish
 */
export function isTurnTool(toolName: string): boolean {
  return TURN_TOOL_NAMES.has(toolName);
}
