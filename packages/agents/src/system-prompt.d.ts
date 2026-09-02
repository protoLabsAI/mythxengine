/**
 * Type declarations for @mythxengine/agents/system-prompt
 *
 * The system-prompt module is the canonical implementation for assembling
 * the gameplay system prompt. Both apps/web /api/chat (streamText) and
 * apps/agent (createAgent) consume it. Manual .d.ts because the agents
 * package skips tsup-generated types to avoid LangChain OOM during build.
 *
 * Implementation lives in five focused modules:
 *   - system-prompt-types.ts      — shared types (this file mirrors)
 *   - system-prompt-snapshot.ts   — formatSessionSnapshot + injection helpers
 *   - system-prompt-pinned.ts     — buildPinnedSlab (static, cacheable)
 *   - system-prompt-state.ts      — buildStateSlab (per-turn always-included)
 *   - system-prompt-history.ts    — buildHistorySlab (compressible: storyPages)
 *   - system-prompt.ts            — orchestrator + public API
 */

export type GamePhase = "session-selection" | "world-creation" | "gameplay";

export type DetectedGamePhase = Exclude<GamePhase, "character-creation">;

export declare function detectGamePhase(
  session: { characters: Record<string, unknown> } | null,
  worldPackId?: string
): DetectedGamePhase;

export interface StoryPage {
  pageNumber: number;
  actNumber: number;
  title?: string;
  text: string;
  keyEvents?: string[];
}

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
  storyPages?: StoryPage[];
  framingContext?: {
    locationId: string;
    locationName: string | null;
    locationDescription: string | null;
    openingSceneHint: string | null;
    activeClockNames: string[];
  } | null;
}

export interface SystemPromptParts {
  staticPart: string;
  dynamicPart: string;
}

export declare function buildSystemPromptParts(
  options: BuildSystemPromptOptions
): Promise<SystemPromptParts>;

export declare function buildSystemPrompt(options: BuildSystemPromptOptions): Promise<string>;

export type WorldGenTier = "small" | "medium" | "large";

export declare function buildWorldGenSystemPrompt(
  sessionId: string,
  campaignSeed: string,
  tier: WorldGenTier
): Promise<string>;
