/**
 * Session state types for persistence
 */

import type { Character, Enemy, NPC } from "../game/index.js";
import type { RNGState, CombatState } from "../game/index.js";

/**
 * Session metadata
 */
export interface SessionMetadata {
  id: string;
  name: string;
  campaignId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Session note
 */
export interface SessionNote {
  id: string;
  timestamp: string;
  content: string;
  tags: string[];
}

/**
 * Full session state for persistence
 */
export interface SessionState {
  // Metadata
  metadata: SessionMetadata;

  // RNG state for determinism
  rng: RNGState;
  seq: number;

  // Characters
  characters: Record<string, Character>;
  npcs: Record<string, NPC>;
  enemies: Record<string, Enemy>;

  // Combat (if active)
  combat: CombatState | null;

  // Session notes
  notes: SessionNote[];

  // Flags and world state
  flags: string[];
  worldState: Record<string, unknown>;
}

/**
 * Create a new empty session
 */
export function createEmptySession(id: string, name: string): SessionState {
  const now = new Date().toISOString();
  return {
    metadata: {
      id,
      name,
      createdAt: now,
      updatedAt: now,
    },
    rng: { seed: Date.now(), cursor: 0 },
    seq: 0,
    characters: {},
    npcs: {},
    enemies: {},
    combat: null,
    notes: [],
    flags: [],
    worldState: {},
  };
}
