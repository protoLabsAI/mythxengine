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
 * Type alias preserved as a separate name so call sites can express
 * intent ("this is the runtime-detected phase, not an arbitrary one").
 * Currently equal to `GamePhase` — the historical `character-creation`
 * branch was removed before this module was split out, leaving the
 * `Exclude` a no-op. If `GamePhase` ever widens to include phases the
 * detector can't return, this alias narrows back to the detectable set.
 */
export type DetectedGamePhase = Exclude<GamePhase, "character-creation">;

/** Closed-act summary, used for the "Previously" history block. */
export interface PriorAct {
  actNumber: number;
  title?: string;
  summary?: string;
  keyEvents?: string[];
  summaryStatus: "none" | "pending" | "complete" | "failed";
}

/**
 * Story page — narrator-voice summary of a window of turns within an act.
 *
 * Phase B of the context-compaction rollout (#439) — once Phase B lands,
 * `storyPages` will replace `priorActs` as the compressible history slot.
 * The shape is parallel to PriorAct on purpose so the renderer is the
 * same; the difference is granularity (a page is ~8 turns, an act is
 * many pages).
 *
 * `pageNumber` is 1-indexed within the session. `actNumber` is the
 * containing act, so a session with 3 acts and 8 pages-per-act has
 * pageNumber 1..24 and actNumber 1..3.
 */
export interface StoryPage {
  pageNumber: number;
  actNumber: number;
  title?: string;
  /** Narrator-voice prose summary. ~150-300 tokens. */
  text: string;
  /** Bullet beats — for training data and quick scanning. */
  keyEvents?: string[];
}

export interface BuildSystemPromptOptions {
  sessionId: string;
  worldPackId?: string;
  phase?: GamePhase;
  tone?: string | null;
  playMode?: "interactive" | "auto";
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
   * Recently-closed act summaries (most recent last). Injected as a
   * "Previously…" block so the GM has narrative memory across act
   * boundaries — the chat message history resets when an act closes,
   * but the summary persists in storage and can re-enter context here.
   *
   * Caller should pass the most recent 3-5 closed acts with
   * `summaryStatus === "complete"`. Pending / failed summaries are
   * skipped at render time.
   */
  priorActs?: PriorAct[];
  /**
   * Story pages — compressed turn windows within active or closed acts.
   *
   * Phase B slot (#439). When non-empty, the renderer prefers pages over
   * `priorActs` since pages are finer-grained. Empty / undefined falls
   * back to act summaries (the existing behavior).
   */
  storyPages?: StoryPage[];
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
