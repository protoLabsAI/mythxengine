/**
 * Shared GM-turn prompt inputs — the context assembly both play paths need.
 *
 * `docs/frame-loop-audit.md` §1 opened with this: "the frame loop reuses
 * the chat loop's model/tool plumbing but skips almost all of its context
 * assembly." Wave-1 (#558) closed the session snapshot and world summary.
 * This module closes the rest — the derivations that live between the
 * session row and `buildSystemPromptParts`:
 *
 *   - party roster (human players + AI companions)
 *   - companion state summaries with behaviour hints
 *   - active act message count (drives the scene-transition nudge)
 *   - complete story pages (the narrative memory that survives act breaks
 *     and, in frame play, the replay window — see docs/dev/frame-memory.md)
 *   - pacing state
 *
 * Both `/api/chat` and the frame turn executor call this, so the GM sees
 * the same world on both transports and the two cannot drift apart again
 * without the drift being visible in one place.
 *
 * Deliberately NOT here: anything transport-specific — message history,
 * client tools, streaming, `loadedSkills` (chat replays it from message
 * history; frames have no equivalent record), or the tool context itself.
 */

import { getActManager, getStoryPageManager } from "../../lib/sqlite-tool-context";

/**
 * Most story pages one GM prompt carries — the newest, oldest-first.
 *
 * Pages are the only history slab that grows with the session: one per
 * ~8 turns on either play path. Sixteen covers ~128 turns of play at a
 * few thousand tokens; older pages stay in `story_pages` but leave the
 * prompt. Folding them into act-level summaries is the follow-up that
 * would keep that memory without the growth.
 */
export const STORY_PAGE_PROMPT_LIMIT = 16;

/** A companion's loyalty trigger, as persisted on the player snapshot. */
export interface LoyaltyTrigger {
  id: string;
  condition: string;
  effect: "increase" | "decrease" | "betray" | "sacrifice";
  magnitude: number;
  fired: boolean;
}

/** The slice of a persisted player this module reads. */
interface PlayerSnapshot {
  id?: string;
  name?: string;
  controlType?: string;
  characterId?: string;
  role?: string;
  aiPersona?: { playstyle?: string };
  companionState?: {
    loyalty?: {
      toParty?: number;
      hiddenAgenda?: string | null;
      triggers?: LoyaltyTrigger[];
    };
    opinions?: { currentMood?: string; grievances?: string[]; disagreements?: string[] };
  };
}

export interface GMTurnPromptInputs {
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
    loyaltyTriggers?: LoyaltyTrigger[];
  }>;
  actMessageCount?: number;
  activeActNumber?: number;
  storyPages: Array<{
    pageNumber: number;
    actNumber: number;
    title?: string;
    text: string;
    keyEvents?: string[];
    /** Frame-play pages: the committed frame turns summarized. */
    frameTurns?: { first: number; last: number };
  }>;
  pacingState: {
    currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
    tensionLevel: number;
    perPlayerSpotlight: Record<string, { lastSpotlightAt: string; totalBeats: number }>;
    sceneBeatCount: number;
  } | null;
}

/**
 * Turn loyalty + mood into the one-line behavioural instruction the prompt
 * shows the GM. Kept as a pure function so the thresholds are testable
 * without standing up a session.
 */
export function describeCompanionBehavior(loyalty: number, mood: string): string {
  let hint: string;
  if (loyalty >= 75) {
    hint = "act loyally and support the party";
  } else if (loyalty >= 50) {
    hint = "cooperate but voice concerns";
  } else if (loyalty >= 25) {
    hint = "act cautiously, prioritise self-interest";
  } else {
    hint = "be uncooperative and may act against party interests";
  }

  if (mood === "angry" || mood === "furious") {
    hint += " — currently angry, may snap or refuse";
  } else if (mood === "frightened" || mood === "scared") {
    hint += " — currently frightened, may hesitate or flee";
  }
  return hint;
}

/**
 * Derive every session-shaped input `buildSystemPromptParts` accepts.
 *
 * Never throws: the act and story-page systems are optional per session,
 * and a GM turn must still run without them. A failure there costs the
 * nudge or the history slab, not the turn.
 */
export async function buildGMTurnPromptInputs(
  sessionId: string,
  sessionSnapshot: Record<string, unknown> | null | undefined
): Promise<GMTurnPromptInputs> {
  const inputs: GMTurnPromptInputs = { storyPages: [], pacingState: null };

  if (sessionSnapshot?.players && typeof sessionSnapshot.players === "object") {
    const players = Object.values(sessionSnapshot.players as Record<string, PlayerSnapshot>);
    const chars = sessionSnapshot.characters as Record<string, { name?: string }> | undefined;
    const nameFor = (p: PlayerSnapshot, fallback: string) =>
      chars?.[p.characterId ?? ""]?.name ?? p.name ?? fallback;

    // Every human player, including the GM/host — they hold a character
    // too. Only spectators are excluded.
    inputs.humanPlayers = players
      .filter((p) => p.controlType === "human" && p.role !== "spectator" && p.characterId)
      .map((p) => ({
        playerId: p.id ?? "",
        name: p.name ?? "Unknown",
        characterName: nameFor(p, "Unknown"),
        characterId: p.characterId ?? "",
      }));

    inputs.aiCompanions = players
      .filter((p) => p.controlType === "ai" && p.characterId)
      .map((p) => ({
        playerId: p.id ?? "",
        name: p.name ?? "AI",
        characterName: nameFor(p, "AI"),
        playstyle: p.aiPersona?.playstyle ?? "tactical",
      }));

    const withState = players.filter((p) => p.controlType === "ai" && p.companionState);
    if (withState.length > 0) {
      inputs.companionStates = withState.map((p) => {
        const cs = p.companionState!;
        const loyalty = cs.loyalty?.toParty ?? 50;
        const mood = cs.opinions?.currentMood ?? "neutral";
        return {
          characterId: p.characterId ?? "",
          characterName: nameFor(p, "AI"),
          playstyle: p.aiPersona?.playstyle ?? "tactical",
          loyalty,
          mood,
          grievances: cs.opinions?.grievances ?? [],
          disagreements: cs.opinions?.disagreements ?? [],
          behaviorHint: describeCompanionBehavior(loyalty, mood),
          loyaltyTriggers: cs.loyalty?.triggers,
        };
      });
    }
  }

  try {
    const activeAct = await getActManager().getActiveAct(sessionId);
    inputs.actMessageCount = activeAct?.messageCount;
    inputs.activeActNumber = activeAct?.actNumber;
  } catch {
    // Act system not initialised for this session — no transition nudge.
  }

  try {
    // The history visible to the model is only the active act (chat) or
    // the last few frames (frame play), so without pages the GM loses
    // narrative memory at every act break and beyond the replay window.
    // `listCompleteForSession` filters pending/failed pages out.
    const pages = await getStoryPageManager().listCompleteForSession(sessionId);
    inputs.storyPages = pages.slice(-STORY_PAGE_PROMPT_LIMIT).map((p) => ({
      pageNumber: p.pageNumber,
      actNumber: p.actNumber,
      title: p.title,
      text: p.text,
      keyEvents: p.keyEvents,
      ...(p.frameTurns ? { frameTurns: p.frameTurns } : {}),
    }));
  } catch (err) {
    console.warn("[gm-turn] story-page load failed:", err);
  }

  inputs.pacingState =
    (sessionSnapshot?.pacingState as GMTurnPromptInputs["pacingState"] | undefined) ?? null;

  return inputs;
}
