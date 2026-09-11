/**
 * System Prompt — shared types
 *
 * Types live in their own module so the focused builders
 * (`system-prompt-pinned`, `system-prompt-state`, `system-prompt-history`)
 * can import them without circular dependencies.
 */

/**
 * Game phases for prompt injection. Character creation runs silently
 * inside the gameplay phase via tool calls — there's no separate phase
 * boundary. (A `character-creation` phase existed historically but
 * `detectGamePhase` never returned it and no caller passed it; it was
 * dead code.)
 */
export type GamePhase = "session-selection" | "world-creation" | "gameplay";

/**
 * The subset of `GamePhase` that `detectGamePhase` can actually return.
 * `character-creation` stays in the broader type for explicit-pass callers
 * but never falls out of detection — character creation runs silently
 * inside the gameplay phase via tool calls. Narrowing here lets consumers
 * skip unreachable branches without losing the broader compat union.
 */
export type DetectedGamePhase = Exclude<GamePhase, "character-creation">;

/**
 * Story page — narrator-voice summary of a window of turns within an act.
 *
 * The compressible-history unit of the system prompt. Pages are the only
 * historical-summary source the prompt consumes — the historic
 * `priorActs` (closed-act summaries) was deleted as part of greenfield
 * cleanup once pages went live.
 *
 * `pageNumber` is 1-indexed within the session, monotonic across acts.
 * `actNumber` is the containing act — a session with 3 acts and 8
 * pages-per-act has pageNumber 1..24 and actNumber 1..3.
 *
 * Caller should pass complete pages only (no pending/failed). The
 * `StoryPageManager.listCompleteForSession` query already filters.
 */
export interface StoryPage {
  pageNumber: number;
  actNumber: number;
  title?: string;
  /** Narrator-voice prose summary. ~150-300 tokens. */
  text: string;
  /** Bullet beats — for training data and quick scanning. */
  keyEvents?: string[];
  /**
   * The committed frame turns a frame-play page summarizes (inclusive).
   * Absent on chat pages, which summarize a window of act messages.
   */
  frameTurns?: { first: number; last: number };
}

export interface BuildSystemPromptOptions {
  sessionId: string;
  worldPackId?: string;
  phase?: GamePhase;
  tone?: string | null;
  playMode?: "interactive" | "auto";
  /**
   * Who writes the prose the player reads.
   *
   * `"dispatch"` (default) is the cc-2.18 pure split the chat path runs:
   * the orchestrator emits tool calls only and every visible word comes
   * from a `dispatch_subagent` persona.
   *
   * `"direct"` is the frame loop. A frame is ONE narration beat returned
   * by the turn executor, which does not surface `dispatch_subagent` at
   * all. Without this switch the frame path inherits system.md's
   * "You emit tool calls only. Period." and phase-gameplay's "No direct
   * prose." — instructions to use a tool that isn't in its toolset, and
   * to withhold the one thing the frame requires. See
   * docs/frame-loop-audit.md §3 ("the critical contradiction").
   */
  narrationMode?: "dispatch" | "direct";
  /** Pre-loaded session state — injected to skip load_session tool call */
  sessionSnapshot?: Record<string, unknown> | null;
  /** Pre-loaded world summary markdown — injected to skip load_world_summary */
  worldSummary?: string | null;
  /** Number of messages in current active act — used for scene transition nudge */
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
  /**
   * Story pages — compressed turn-window summaries that flow into the
   * "Story so far" history block. Sole source of historical narrative
   * memory injected into the prompt; closed-act summaries were retired
   * in favor of finer-grained pages.
   *
   * Caller should pass complete pages oldest-first. Empty/undefined
   * means no history block renders.
   */
  storyPages?: StoryPage[];
  /**
   * Deterministic framing context emitted by the `onSessionStart`
   * lifecycle hook on turn 1. Renders as an explicit fenced block in
   * the Pre-Loaded Context section so the orchestrator's first prompt
   * sees the starting location + opening scene hint as data, not as
   * something it needs to derive via tool calls. Absent on subsequent
   * turns; same data lives durably in `sessionSnapshot.currentLocationId`
   * and `sessionSnapshot.activeClocks` after the hook runs.
   */
  framingContext?: {
    locationId: string;
    locationName: string | null;
    locationDescription: string | null;
    openingSceneHint: string | null;
    activeClockNames: string[];
  } | null;
}

/**
 * The system prompt is split into three conceptual slabs:
 *
 * 1. **Pinned** (`staticPart`): rules, templates, party roster. Stable
 *    per-session — Anthropic prompt caching applies here. Comes first
 *    so the cache key is shared across turns.
 *
 * 2. **State** (`statePart`, internal): pre-loaded session/world,
 *    PC internal states, pacing, scene-transition nudge. Per-turn
 *    always-included signals about *now*.
 *
 * 3. **History** (`historyPart`, internal): "Previously" block — prior
 *    act summaries today, story pages once Phase B (#70) ships. This
 *    is the *compressible* slot — droppable if context pressure
 *    mounts, replaceable when a higher-fidelity summary arrives.
 *
 * The public API exposes only the two-half split (`staticPart` + a
 * concatenated `dynamicPart` = state + history) since that's what both
 * consumers (apps/web/src/app/api/chat/route.ts and the standalone
 * deep-agent server) actually need: the static slab for caching, the
 * dynamic tail for per-turn injection.
 */
export interface SystemPromptParts {
  staticPart: string;
  dynamicPart: string;
}
