/**
 * Session State Helpers
 *
 * DRY helpers for accessing session state in API routes.
 * Eliminates repeated unsafe casts of session.players and session.worldState.
 */

import type { SessionState, Player } from "@rpg-mcp/types";

// ── Player Helpers ──────────────────────────────────────────────────────────

/**
 * Get all players from a session as a typed array.
 */
export function getSessionPlayers(session: SessionState): Player[] {
  return Object.values(session.players ?? {});
}

/**
 * Get a single player by ID.
 */
export function getSessionPlayer(session: SessionState, playerId: string): Player | undefined {
  return (session.players ?? {})[playerId];
}

/**
 * Get all human non-GM players (the actual game participants).
 */
export function getHumanPlayers(session: SessionState): Player[] {
  return getSessionPlayers(session).filter((p) => p.controlType === "human" && p.role !== "gm");
}

/**
 * Get all AI-controlled PC players (companions).
 */
export function getAIPlayers(session: SessionState): Player[] {
  return getSessionPlayers(session).filter((p) => p.controlType === "ai" && p.role !== "gm");
}

/**
 * Get all PC players (human + AI, excluding GM).
 */
export function getPCPlayers(session: SessionState): Player[] {
  return getSessionPlayers(session).filter((p) => p.role !== "gm" && p.characterId);
}

// ── World State Helpers ─────────────────────────────────────────────────────

export interface WorldState {
  joinCode?: string;
  readyStates?: Record<string, boolean>;
  status?: string;
  startedAt?: string;
  members?: Record<string, { displayName: string; role: string; joinedAt: string }>;
  [key: string]: unknown;
}

/**
 * Get the world state with proper typing.
 */
export function getWorldState(session: SessionState): WorldState {
  return (session.worldState ?? {}) as WorldState;
}

// ── Character Helpers ───────────────────────────────────────────────────────

/**
 * Get character name by ID from session state.
 */
export function getCharacterName(session: SessionState, characterId: string): string | undefined {
  const characters = session.characters ?? {};
  const char = (characters as Record<string, { name?: string }>)[characterId];
  return char?.name;
}
