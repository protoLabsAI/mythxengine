/**
 * Game Snapshot Schemas
 *
 * Zod schemas for frontend display and agent state synchronization.
 * These represent denormalized game state snapshots used for UI rendering
 * and state synchronization between the agent and frontend.
 *
 * Using Zod provides:
 * - Runtime validation
 * - TypeScript type inference
 * - Single source of truth for schema + type
 */

import { z } from "zod";

// ============================================================================
// Character Snapshot
// ============================================================================

/**
 * Compact character representation for frontend display
 */
export const CharacterSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  hp: z.number(),
  maxHp: z.number(),
  conditions: z.array(z.string()),
  isPlayer: z.boolean(),
  stress: z.object({
    current: z.number(),
    max: z.number(),
  }).optional(),
});

export type CharacterSnapshot = z.infer<typeof CharacterSnapshotSchema>;

// ============================================================================
// Combatant Snapshot
// ============================================================================

/**
 * Individual combatant in combat
 */
export const CombatantSnapshotSchema = z.object({
  id: z.string(),
  name: z.string(),
  hp: z.number(),
  maxHp: z.number(),
  initiative: z.number(),
  isEnemy: z.boolean(),
});

export type CombatantSnapshot = z.infer<typeof CombatantSnapshotSchema>;

// ============================================================================
// Combat Snapshot
// ============================================================================

/**
 * Combat state snapshot for frontend display
 */
export const CombatSnapshotSchema = z.object({
  active: z.boolean(),
  round: z.number(),
  currentTurnId: z.string().nullable(),
  combatants: z.array(CombatantSnapshotSchema),
});

export type CombatSnapshot = z.infer<typeof CombatSnapshotSchema>;

// ============================================================================
// Time Snapshot
// ============================================================================

/**
 * Time state snapshot
 */
export const TimeSnapshotSchema = z.object({
  day: z.number(),
  hour: z.number(),
  minute: z.number(),
  formatted: z.string(),
});

export type TimeSnapshot = z.infer<typeof TimeSnapshotSchema>;

// ============================================================================
// Game Snapshot
// ============================================================================

/**
 * Denormalized game state for frontend sync
 * Updated after each agent execution
 */
export const GameSnapshotSchema = z.object({
  sessionId: z.string(),
  worldPackId: z.string().nullable(),
  characters: z.array(CharacterSnapshotSchema),
  combat: CombatSnapshotSchema.nullable(),
  time: TimeSnapshotSchema,
  lastUpdated: z.string(),
});

export type GameSnapshot = z.infer<typeof GameSnapshotSchema>;

// ============================================================================
// Agent State (for CopilotKit frontend sync)
// ============================================================================

/**
 * Game event for frontend synchronization.
 * These are emitted by tools and synced to the frontend for rendering.
 */
export const GameEventForSyncSchema = z.object({
  /** Event type identifier */
  type: z.string(),
  /** Timestamp when the event occurred */
  timestamp: z.string(),
  /** Event payload (specific to event type) */
  payload: z.record(z.unknown()),
});

export type GameEventForSync = z.infer<typeof GameEventForSyncSchema>;

/**
 * Agent state synced from the LangGraph backend to the frontend.
 * Used by useCoAgent to access current game state and activity.
 */
export const AgentStateSchema = z.object({
  /** Current session ID */
  sessionId: z.string().nullable(),
  /** Current world pack ID */
  worldPackId: z.string().nullable(),
  /** Current activity message for UI display (null when idle) */
  currentActivity: z.string().nullable(),
  /** Denormalized game state snapshot */
  gameSnapshot: GameSnapshotSchema.nullable(),
  /** Whether the agent has been initialized */
  initialized: z.boolean().optional(),
  /** Pending events for frontend consumption (cleared after processing) */
  pendingEvents: z.array(GameEventForSyncSchema).optional(),
});

export type AgentState = z.infer<typeof AgentStateSchema>;
