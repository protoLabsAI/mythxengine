/**
 * Session state types for persistence
 */

import type { Character, Enemy, NPC, GameTime, Deadline, Player, TurnState } from "../game/index.js";
import type { RNGState, CombatState } from "../game/index.js";
import { createInitialGameTime } from "../game/index.js";

/**
 * World generation session state (minimal interface)
 * Full implementation in @rpg-mcp/worlds package
 */
export interface WorldGenerationSession {
  /** World seed (null until seeding complete) */
  worldSeed: unknown | null;

  /** Generated content */
  generatedContent: {
    archetypes: unknown[];
    monsters: unknown[];
    items: unknown[];
    encounters: unknown[];
    locations: unknown[];
    npcs: unknown[];
    conditions: unknown[];
    factions: unknown[];
    narrative: unknown | null;
    situations: unknown[];
    arcs: unknown[];
  };

  /** Expanded content */
  expansions: {
    locations: unknown[];
    archetypes: unknown[];
    npcs: unknown[];
    monsters: unknown[];
  };

  /** Generation status */
  status: "idle" | "seeding" | "generating" | "expanding" | "assembling" | "complete";

  /** Generation history */
  history: Array<{
    id: string;
    type: string;
    startedAt: string;
    completedAt: string | null;
    status: "pending" | "in_progress" | "completed" | "failed";
    error?: string;
    generatedIds: string[];
  }>;

  /** Assembled world pack ID (if complete) */
  worldPackId: string | null;
}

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

  // Game time tracking
  gameTime: GameTime;

  // Active deadlines/countdowns
  deadlines: Deadline[];

  // World generation (optional)
  generation?: WorldGenerationSession;

  // Multi-player support (optional, backwards compatible)
  /** Players in the session (human and AI) */
  players?: Record<string, Player>;
  /** Turn coordination state (null if not in turn-based mode) */
  turns?: TurnState | null;
  /** The GM player ID */
  gmPlayerId?: string;
}

/**
 * Create a new empty generation session
 */
export function createEmptyGenerationSession(): WorldGenerationSession {
  return {
    worldSeed: null,
    generatedContent: {
      archetypes: [],
      monsters: [],
      items: [],
      encounters: [],
      locations: [],
      npcs: [],
      conditions: [],
      factions: [],
      narrative: null,
      situations: [],
      arcs: [],
    },
    expansions: {
      locations: [],
      archetypes: [],
      npcs: [],
      monsters: [],
    },
    status: "idle",
    history: [],
    worldPackId: null,
  };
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
    gameTime: createInitialGameTime(),
    deadlines: [],
  };
}
