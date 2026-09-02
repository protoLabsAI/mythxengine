/**
 * Minimal type declarations for @mythxengine/agents
 *
 * Full type generation causes OOM due to LangChain types.
 * This file exports only the types needed by consumers.
 */

import type { WorldContentPack, WorldSeed } from "@mythxengine/worlds";
import type { Attributes, Span } from "@opentelemetry/api";

// ============================================================================
// World Generation Types
// ============================================================================

export type WorldGenPhase = "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";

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

export function registerProgressPublisher(packId: string, publisher: ProgressPublisher): void;

export function unregisterProgressPublisher(packId: string): void;

/**
 * @deprecated Use registerProgressPublisher instead for concurrent safety
 */
export function setProgressPublisher(publisher: ProgressPublisher | null): void;

// ============================================================================
// System Prompt Assembly
//
// Re-exported from system-prompt.ts via index.ts. Declared here for the
// `@mythxengine/agents` (default) entry's manual types (the package skips
// tsup-generated dts to dodge LangChain OOM). For consumers importing from
// the `@mythxengine/agents/system-prompt` subpath, see system-prompt.d.ts.
// ============================================================================

export type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

export type DetectedGamePhase = Exclude<GamePhase, "character-creation">;

export declare function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): DetectedGamePhase;

export interface BuildSystemPromptOptions {
  sessionId: string;
  worldPackId?: string;
  phase?: GamePhase;
  tone?: string | null;
  playMode?: "interactive" | "auto";
  /**
   * Who writes the prose the player reads. `"dispatch"` (default) is the
   * pure split the chat path runs — orchestrator emits tool calls only,
   * prose comes from `dispatch_subagent`. `"direct"` is the frame loop,
   * which has no `dispatch_subagent` and needs the beat written inline.
   * See docs/frame-loop-audit.md §3.
   */
  narrationMode?: "dispatch" | "direct";
  sessionSnapshot?: Record<string, unknown> | null;
  worldSummary?: string | null;
  actMessageCount?: number;
  humanPlayers?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    characterId: string;
  }>;
  aiCompanions?: Array<{
    playerId: string;
    name: string;
    characterName: string;
    playstyle: string;
  }>;
  companionStates?: Array<{
    characterId: string;
    characterName: string;
    playstyle: string;
    loyalty: number;
    mood: string;
    grievances: string[];
    disagreements: string[];
    behaviorHint: string;
    loyaltyTriggers?: Array<{
      id: string;
      condition: string;
      effect: "increase" | "decrease" | "betray" | "sacrifice";
      magnitude: number;
      fired: boolean;
    }>;
  }>;
  pacingState?: {
    currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
    tensionLevel: number;
    perPlayerSpotlight: Record<string, { lastSpotlightAt: string; totalBeats: number }>;
    sceneBeatCount: number;
  } | null;
  framingContext?: {
    locationId: string;
    locationName: string | null;
    locationDescription: string | null;
    openingSceneHint: string | null;
    activeClockNames: string[];
  } | null;
}

export declare function buildSystemPrompt(options: BuildSystemPromptOptions): Promise<string>;

export declare function buildWorldGenSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: WorldGenWorkflowInput["tier"]
): Promise<string>;

// ============================================================================
// OTel Telemetry — parent-span helpers for the world-gen pipeline.
// Implementation in src/telemetry.ts; see that file for rationale.
// ============================================================================

export interface SpanMetadata {
  phase: string;
  tier?: string;
  attempt?: number;
  count?: number;
}

export declare function withWorldGenSpan<T>(
  packId: string,
  attrs: Attributes,
  fn: () => Promise<T>
): Promise<T>;

export declare function withLLMSpan<T>(
  spanName: string,
  metadata: SpanMetadata,
  fn: (span: Span) => Promise<T>
): Promise<T>;

export declare function recordLLMUsage(
  span: Span,
  response: unknown,
  modelName?: string,
  provider?: string
): void;

export declare function withImageBakeSpan<T>(
  packId: string,
  fn: (span: Span) => Promise<T>
): Promise<T>;

export declare function startChatTurnSpan(
  sessionId: string,
  attrs: Attributes
): {
  span: Span;
  runInContext: <T>(fn: () => T) => T;
};

export declare function endChatTurnSpan(span: Span, result: "ok" | unknown): void;

export declare function withSessionSpan<T>(
  name: string,
  sessionId: string,
  attrs: Attributes,
  fn: () => Promise<T>
): Promise<T>;
