/**
 * Type declarations for @mythxengine/agents/system-prompt
 *
 * The system-prompt module is the canonical implementation for assembling
 * the gameplay system prompt. Both apps/web /api/chat (streamText) and
 * apps/agent (createAgent) consume it. Manual .d.ts because the agents
 * package skips tsup-generated types to avoid LangChain OOM during build.
 */

export type GamePhase = "session-selection" | "world-creation" | "gameplay";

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
  priorActs?: Array<{
    actNumber: number;
    title?: string;
    summary?: string;
    keyEvents?: string[];
    summaryStatus: "none" | "pending" | "complete" | "failed";
  }>;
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
