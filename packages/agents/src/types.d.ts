/**
 * Minimal type declarations for @rpg-mcp/agents
 *
 * Full type generation causes OOM due to LangChain types.
 * This file exports only the types needed by consumers.
 */

import type { WorldContentPack, WorldSeed } from "@rpg-mcp/worlds";

// ============================================================================
// World Generation Types
// ============================================================================

export type WorldGenPhase =
  | "seed"
  | "wave1"
  | "wave2"
  | "assembly"
  | "complete"
  | "error";

export interface WorldGenWorkflowInput {
  /** The creative concept for the world */
  campaignSeed: string;
  /** Size of the world pack */
  tier: "small" | "medium" | "large";
  /** Unique identifier for this generation */
  packId: string;
}

export interface WorldGenState {
  input: WorldGenWorkflowInput;
  phase: WorldGenPhase;
  progress: number;
  error: string | null;
  worldSeed: WorldSeed | null;
  worldPack: WorldContentPack | null;
  archetypes: unknown[];
  monsters: unknown[];
  items: unknown[];
  encounters: unknown[];
  locations: unknown[];
  npcs: unknown[];
  narrative: unknown | null;
  situations: unknown[];
  arcs: unknown[];
}

// ============================================================================
// Workflow Factory
// ============================================================================

export interface WorldGenWorkflow {
  invoke(
    input: { input: WorldGenWorkflowInput },
    config?: { configurable?: { thread_id?: string } }
  ): Promise<WorldGenState>;

  stream(
    input: { input: WorldGenWorkflowInput },
    config?: { configurable?: { thread_id?: string } }
  ): AsyncGenerator<Partial<WorldGenState>, void, unknown>;
}

export function createWorldGenWorkflow(): WorldGenWorkflow;

// ============================================================================
// Progress Publisher
// ============================================================================

export type ProgressPublisher = (
  packId: string,
  phase: WorldGenPhase,
  progress: number,
  message: string,
  details?: Record<string, unknown>
) => Promise<void>;

export function registerProgressPublisher(
  packId: string,
  publisher: ProgressPublisher
): void;

export function unregisterProgressPublisher(packId: string): void;

/**
 * @deprecated Use registerProgressPublisher instead for concurrent safety
 */
export function setProgressPublisher(publisher: ProgressPublisher | null): void;
