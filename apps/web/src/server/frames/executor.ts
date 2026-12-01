/**
 * Frame turn executor — runs ONE GM turn and returns the next GameFrame.
 *
 * The other half of the frame loop (project.ts is the state half):
 * player input → generateText with the same model/tools/system-prompt
 * plumbing as /api/chat → turn artifacts (narration, dialogue/shop/rest
 * bands) extracted from the turn's text + tool results → merged onto
 * the state projection.
 *
 * Scope notes:
 * - Whole-frame contract: the turn resolves fully server-side and the
 *   POST returns the complete GameFrame. While it resolves, narration
 *   text deltas stream to the session's chat channel (see
 *   ./stream-events.ts) so the frame page can show prose live.
 * - Suggested actions are static per scene type (combat verbs); GM-
 *   curated actions come later via a structured emit.
 * - take_rest resolves a rest mechanically, so its band carries the
 *   outcome summary as the camp event rather than pre-choice options.
 */

import { randomUUID } from "crypto";
import { allSharedTools, showPictureTool } from "@mythxengine/tools";
import type {
  BrowseShopOutput,
  SetPartyLocationOutput,
  ShowPictureKind,
  ShowPictureOutput,
} from "@mythxengine/tools";
import type { SessionWriteFence } from "@mythxengine/storage";
import { buildSystemPromptParts } from "@mythxengine/agents/system-prompt";
import {
  startChatTurnSpan,
  endChatTurnSpan,
  startChildSpan,
  endChildSpan,
  setSpanIO,
  setTraceIO,
} from "@mythxengine/agents";
import type {
  FrameDialogue,
  FrameLeadReveal,
  FrameResolution,
  FrameRest,
  FrameShop,
  GameFrame,
  PendingTurn,
  PendingTurnStakes,
  PendingTurnToolResult,
  SessionState,
  SessionWorldState,
} from "@mythxengine/types";
import {
  BASE_FITD,
  FrameTurnBeatsSchema,
  PendingTurnSchema,
  PendingTurnToolResultSchema,
  GM_MOVE_DESCRIPTIONS,
  type FitdConfig,
  type GMMove,
} from "@mythxengine/types";
import { getFitd, isRollUnder, type RulesContext } from "@mythxengine/engine";
import { getEventBus, createEvent } from "../eventBus";
import { getModel } from "../../lib/ai-provider";
import {
  getActiveToolDefinitions,
  getToolDefinitionsForPhases,
  type GamePhase,
} from "../../lib/active-tools";
import { createSqliteToolContext, getActManager } from "../../lib/sqlite-tool-context";
import {
  runOnSessionStart,
  type FramingContext,
  type OnSessionStartRanResult,
} from "../../lib/lifecycle/on-session-start";
import { buildGameSnapshot } from "../game-loop/sync";
import type { WorldContentPack } from "@mythxengine/worlds";
import { getWorldSummary } from "../world-summary";
import { buildGMTurnPromptInputs, formatTurnFacts } from "../gm-turn/prompt-inputs";
import { startTrainingTurn, type TrainingTurnHandle } from "../gm-turn/training-events";
import { createApiSdkGMTurnPort, logBookkeepFailure } from "../gm-turn/api-sdk-turn";
import { BOOKKEEPING_TOOLS, buildBookkeepPrompt, isBookkeepingTool } from "../gm-turn/bookkeep";
import type {
  HostGMHoldCandidate,
  HostGMTurnMessage,
  HostGMTurnPort,
  HostGMTurnStep,
  HostGMTurnToolExecutor,
} from "../gm-turn/host-turn";
import { HELD_TOOL_RESULT } from "../gm-turn/host-turn";
import { awaitingFor, decisionKindOf } from "./decide";
import { buildStakesAwaiting, rollActorOf, stakesGateOf, type StakesConfirmPolicy } from "./stakes";
import { FRAME_REPLAY_WINDOW } from "./memory";
import { projectGameFrame } from "./project";
import {
  pictureArtAvailable,
  prefetchSceneArt,
  requestPicture,
  requestSceneArt,
  type PictureRequest,
} from "./scene-art";
import type { FrameTurnResult, StoredTurnBeats } from "./turn-result";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  type FrameBeatCommittedPayload,
  type FrameNarrationDeltaPayload,
  type FrameStakesBeatPayload,
  type FrameTurnFinishedPayload,
  type FrameTurnStartedPayload,
} from "./stream-events";

export const FRAME_GM_STEP_CAP = 12;

/** Max frames kept in worldState.frameHistory — oldest dropped first. */
const FRAME_HISTORY_CAP = 100;

/** Minimum gap between FRAME_NARRATION_DELTA publishes (≤10 events/sec). */
const DELTA_FLUSH_INTERVAL_MS = 100;

/**
 * What a turn runs on: the player's intent, or the session's opening turn.
 * The opening turn is server-driven — the GM frames the first scene
 * unprompted — so it carries no player line: the model reads
 * OPENING_TURN_PROMPT, and the committed frame has no `playerInput` or
 * `playerCharacterId` (the turn log draws no player row for it).
 */
export type FrameTurnInput =
  | {
      /** Player intent — free text, or a suggested-action label. */
      text: string;
      opening?: never;
    }
  | { opening: true; text?: never };

/** The user message the GM reads on the opening turn. Never shown to the player. */
export const OPENING_TURN_PROMPT =
  "Begin the session. Frame the opening scene: where the party is, what is happening around them, and end on a concrete hook they can act on.";

/**
 * Whether a stored beat belongs to the opening turn: turn 1 committed
 * without a player line. A turn-1 frame played from player text keeps it.
 */
function isOpeningBeat(beat: Pick<GameFrame, "turn" | "playerInput">): boolean {
  return beat.turn === 1 && beat.playerInput === undefined;
}

/** The user message a stored frame replays as in conversation memory. */
function replayInputOf(past: GameFrame): string {
  if (past.playerInput !== undefined) return past.playerInput;
  return isOpeningBeat(past) ? OPENING_TURN_PROMPT : "(the player acts)";
}

export interface FrameTurnOptions {
  /** Internal provider seam. The HTTP route omits this and remains on API SDK. */
  turnPort?: HostGMTurnPort;
  /** HTTP disconnect/cancel signal, forwarded to the transport and tools. */
  signal?: AbortSignal;
  /** Durable request-ledger dispatch wrapper (#665). */
  executeTool?: HostGMTurnToolExecutor;
  /** SQLite ownership fence applied atomically to every session write. */
  writeFence?: SessionWriteFence;
  /** Durable HTTP request identity used to correlate stream events. */
  requestId?: string;
  /**
   * Pause at DECIDE (#863 Phase 1, S3): when RESOLVE ends on a roll that
   * offers a push or resist, skip NARRATE and save the turn as
   * `worldState.pendingTurn` for `resumePendingTurn`. Off by default — the
   * turn route turns it on together with the decision route that resumes it.
   */
  pauseForDecisions?: boolean;
  /**
   * Stakes confirm (#577 S4): when the player's input was unstaked and
   * RESOLVE's first roll matches this policy, hold that roll unexecuted and
   * save the turn as a STAKES `worldState.pendingTurn` ("Roll or Rethink?").
   * Absent: nothing is held. The route sets it per request (default
   * "desperate", player-adjustable) once the decision route can answer a
   * stakes pause.
   */
  stakesConfirm?: StakesConfirmPolicy;
  /**
   * The input came with stakes — a suggested action whose chip showed them,
   * so its click was the confirm. A staked input never pauses at STAKES.
   */
  staked?: boolean;
}

/**
 * What continuing a STAKES pause needs: a resume's options, and whether the
 * continued RESOLVE may pause again at DECIDE (default on — the decision
 * route that continues the turn can answer that pause too).
 */
export type ContinuePendingTurnOptions = ResumePendingTurnOptions &
  Pick<FrameTurnOptions, "pauseForDecisions">;

/** What resuming a paused turn needs beyond the turn's own options. */
export type ResumePendingTurnOptions = Pick<
  FrameTurnOptions,
  "turnPort" | "signal" | "writeFence" | "requestId" | "executeTool"
>;

export interface ToolResultLike {
  toolName: string;
  output?: unknown;
  result?: unknown;
}

/**
 * Consequence shapes the resist window reads. Both `damage_character` and
 * `attack` report the target by NAME rather than id, so the match is on
 * the party roster's names.
 */
interface DamageEnvelopeLike {
  character?: string;
  amount?: number;
  result?: { attacker?: string; defender?: string; damage?: number; grazeDamage?: number };
  attacker?: string;
  defender?: string;
  damage?: number;
  grazeDamage?: number;
}

/**
 * Find the harm this beat landed on `actorName`, if any — the offer the
 * RESIST chip makes (#578). Two shapes, both from the feel-report's
 * transcript: the GM damages the actor after a failed roll, or an enemy
 * attack names them defender.
 *
 * Scans only results AFTER the resolution: damage that preceded the roll
 * belongs to an earlier beat and is not resistable now.
 */
function resistableOf(
  later: ToolResultLike[],
  actorName: string
): { severity: string; damage: number } | undefined {
  for (const r of later) {
    const env = (r.output ?? r.result) as DamageEnvelopeLike | undefined;
    if (!env) continue;

    if (r.toolName === "damage_character" && env.character === actorName) {
      const amount = env.amount;
      if (typeof amount === "number" && amount > 0) {
        return { severity: `${Math.round(amount)} harm`, damage: amount };
      }
    }

    if (r.toolName === "attack") {
      const res = env.result ?? env;
      if (res.defender !== actorName) continue;
      const dmg = res.damage ?? res.grazeDamage;
      if (typeof dmg === "number" && dmg > 0) {
        const attacker = res.attacker;
        return {
          severity: `${Math.round(dmg)} harm${attacker ? ` — ${attacker}` : ""}`,
          damage: dmg,
        };
      }
    }
  }
  return undefined;
}

/** A tool result as worldState.pendingTurn keeps it: the output, verbatim. */
function pendingToolResultOf(result: ToolResultLike): PendingTurn["toolResults"][number] {
  return { toolName: result.toolName, output: result.output ?? result.result };
}

/** The stub a held (or post-hold) call returned to the model: it never ran. */
function isHeldStub(output: unknown): boolean {
  return (
    typeof output === "object" &&
    output !== null &&
    Object.keys(output).length === 1 &&
    (output as { held?: unknown }).held === HELD_TOOL_RESULT.held
  );
}

function resultsOf(steps: HostGMTurnStep[]): ToolResultLike[] {
  return steps.flatMap((step) => step.toolResults);
}

function outputOf<T>(results: ToolResultLike[], toolName: string): T | undefined {
  // Last call wins — if the GM opened two dialogues, frame the latest.
  for (let i = results.length - 1; i >= 0; i--) {
    if (results[i].toolName === toolName) {
      return (results[i].output ?? results[i].result) as T;
    }
  }
  return undefined;
}

/** Shared shape of the roll_test / attack envelope fields the frame needs. */
interface ResolutionEnvelopeLike {
  outcome?: FrameResolution["tier"];
  summary?: string;
  result?: {
    characterId?: string;
    skill?: string | null;
    ability?: string;
    difficulty?: number;
    weapon?: string;
    defender?: string;
    margin?: number;
    roll?: { natural?: number; total?: number };
    position?: FrameResolution["position"];
    effectLevel?: FrameResolution["effect"];
  };
  state_delta?: {
    push_available?: boolean;
    clocks_ticked?: Array<{
      clockId: string;
      clockName: string;
      previousStage: number;
      currentStage: number;
      totalStages: number;
      reachedDoom?: boolean;
      playerVisible?: boolean;
      narrative?: string;
    }>;
  };
  suggested_next?: { gm_moves?: GMMove[] };
}

/**
 * Project the turn's LAST roll_test / attack envelope onto the frame's
 * resolution slot — the dice beat the outcome card stages (tier banner,
 * named GM move, clock ticks). Returns undefined when the turn resolved
 * without dice or the envelope is missing its core fields (errored tool
 * outputs ride the results array too — see #549).
 */
/**
 * The RESIST offer for a resolution, if this beat landed harm the player
 * could spend stress to reduce (#578). Returns a spreadable partial so
 * the caller stays a single object literal.
 *
 * Shape 1 — a partial/failure roll, then harm on the actor afterwards.
 * Shape 2 — the resolution IS an enemy attack that hit a party member;
 * there is no "later" damage call because the attack itself is the harm.
 * The offer is the defender's, so shape 2 also carries their `actorId`.
 */
function resistableFor(
  results: ToolResultLike[],
  index: number,
  env: ResolutionEnvelopeLike,
  toolName: string,
  party?: Array<{ id: string; name: string }>
): { resistable: { severity: string; damage?: number }; actorId?: string } | undefined {
  const roster = party ?? [];

  // Shape 1: the consequence of a failed roll.
  if (
    env.outcome === "partial" ||
    env.outcome === "failure" ||
    env.outcome === "critical_failure"
  ) {
    const actorName = roster.find((c) => c.id === env.result?.characterId)?.name;
    if (actorName) {
      const hit = resistableOf(results.slice(index + 1), actorName);
      if (hit) return { resistable: hit };
    }
  }

  // Shape 2: an enemy swung and connected with someone in the party.
  if (toolName === "attack") {
    // The attack result names its defender, not a characterId, so the
    // RESIST belongs to the defender's roster id (#1026).
    const defender = env.result?.defender;
    const defenderId = defender ? roster.find((c) => c.name === defender)?.id : undefined;
    if (defender && defenderId) {
      const hit = resistableOf([results[index]], defender);
      if (hit) return { resistable: hit, actorId: defenderId };
    }
  }

  return undefined;
}

/**
 * Every roll the turn made, projected onto a FrameResolution — one per
 * roll_test / attack result, in call order (#863 Phase 1). Each becomes
 * an outcome beat; errored envelopes (no outcome or roll) are skipped.
 */
interface RollEntry {
  /** Position of the roll in the turn's results. */
  index: number;
  toolName: string;
  env: ResolutionEnvelopeLike & {
    outcome: FrameResolution["tier"];
    result: { roll: { natural: number; total: number } };
  };
}

/**
 * The turn's usable rolls, in call order: roll_test / attack results whose
 * envelope carries an outcome and a roll. Each becomes one outcome beat.
 */
function rollEntriesOf(results: ToolResultLike[]): RollEntry[] {
  const entries: RollEntry[] = [];
  for (let i = 0; i < results.length; i++) {
    const { toolName } = results[i];
    if (toolName !== "roll_test" && toolName !== "attack") continue;

    const env = (results[i].output ?? results[i].result) as ResolutionEnvelopeLike | undefined;
    const roll = env?.result?.roll;
    if (!env?.outcome || typeof roll?.natural !== "number" || typeof roll?.total !== "number") {
      continue;
    }
    entries.push({ index: i, toolName, env: env as RollEntry["env"] });
  }
  return entries;
}

/**
 * Whether a roll's RESIST offer can still change as the turn goes on: a
 * failed roll by a party member whose harm has not landed yet. Its
 * resolution is only final once that harm lands or the turn ends, because
 * `resistableFor` reads the results after it (#988).
 */
function awaitsLaterHarm(
  results: ToolResultLike[],
  entry: RollEntry,
  party: Array<{ id: string; name: string }> | undefined,
  fitd: FitdConfig
): boolean {
  if (!fitd.stressSpends) return false;
  const { outcome } = entry.env;
  if (outcome !== "partial" && outcome !== "failure" && outcome !== "critical_failure") {
    return false;
  }
  const actorName = (party ?? []).find((c) => c.id === entry.env.result.characterId)?.name;
  if (!actorName) return false;
  return resistableOf(results.slice(entry.index + 1), actorName) === undefined;
}

export function resolutionsOf(
  results: ToolResultLike[],
  party?: Array<{ id: string; name: string }>,
  fitd: FitdConfig = BASE_FITD,
  rollUnder = false
): FrameResolution[] {
  const resolutions: FrameResolution[] = [];
  for (const { index: i, toolName, env } of rollEntriesOf(results)) {
    const roll = env.result.roll;

    const testLabel =
      toolName === "roll_test"
        ? [
            (env.result?.skill ?? env.result?.ability ?? "").toUpperCase(),
            // In a roll-under world `difficulty` is the target the roll has
            // to come in under, not a difficulty class (#781)
            typeof env.result?.difficulty === "number"
              ? rollUnder
                ? `under ${env.result.difficulty}`
                : `DC ${env.result.difficulty}`
              : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        : [env.result?.weapon, env.result?.defender].filter(Boolean).join(" vs ") || undefined;

    resolutions.push({
      tier: env.outcome,
      summary: env.summary ?? "",
      testLabel,
      roll: {
        natural: roll.natural,
        total: roll.total,
        margin: typeof env.result?.margin === "number" ? env.result.margin : undefined,
        // Margin reads target − total there, so the card needs the mode (#781)
        ...(rollUnder && toolName === "roll_test" ? { rollUnder: true } : {}),
      },
      // Only worlds with position and effect put them on the envelope
      ...(env.result?.position ? { position: env.result.position } : {}),
      ...(env.result?.effectLevel ? { effect: env.result.effectLevel } : {}),
      gmMoves: (env.suggested_next?.gm_moves ?? []).map((id) => ({
        id,
        label: id.replace(/_/g, " ").toUpperCase(),
        description: GM_MOVE_DESCRIPTIONS[id],
      })),
      // The frame is a player surface: hidden clocks tick REDACTED —
      // an unnamed "something advances" beat. Name, stage numbers,
      // doom flag, and narrative stay GM-only until reveal_clock.
      clocksTicked: (env.state_delta?.clocks_ticked ?? []).map((c) =>
        c.playerVisible === false
          ? { clockId: c.clockId, name: "▓▓▓▓▓", hidden: true, reachedDoom: false }
          : {
              clockId: c.clockId,
              name: c.clockName,
              hidden: false,
              previousStage: c.previousStage,
              currentStage: c.currentStage,
              totalStages: c.totalStages,
              reachedDoom: c.reachedDoom ?? false,
              narrative: c.narrative,
            }
      ),
      pushAvailable: env.state_delta?.push_available ?? false,
      actorId: env.result?.characterId,
      // RESIST spends stress, so only worlds with stress spends offer it.
      // An enemy attack's offer carries the defender's actorId, overriding.
      ...((fitd.stressSpends && resistableFor(results, i, env, toolName, party)) || {}),
    });
  }
  return resolutions;
}

/**
 * The character the session's human player plays — whose intent a frame
 * turn's `playerInput` is. The turn routes don't say who submitted a turn,
 * so this is the first human-controlled player linked to a character that
 * exists; undefined when there is none.
 */
export function humanPlayerCharacterIdOf(session: SessionState): string | undefined {
  const characters = session.characters ?? {};
  return Object.values(session.players ?? {}).find(
    (p) => p.controlType === "human" && p.characterId !== undefined && p.characterId in characters
  )?.characterId;
}

/** The ids of the session's clocks still hidden from the player. */
export function hiddenClockIdsOf(session: SessionState): Set<string> {
  return new Set(
    (session.activeClocks ?? []).filter((c) => !c.playerVisible).map((c) => c.clockId)
  );
}

/** The `start_situation_clock` output fields a reveal reads. */
interface StartedClockLike {
  clock?: { id?: string; playerVisible?: boolean };
}

/** The ids of the clocks this turn's `start_situation_clock` calls started hidden. */
function clocksStartedHiddenOf(results: readonly ToolResultLike[]): string[] {
  const ids: string[] = [];
  for (const result of results) {
    if (result.toolName !== "start_situation_clock") continue;
    const clock = ((result.output ?? result.result) as StartedClockLike | undefined)?.clock;
    if (clock?.id && clock.playerVisible === false) ids.push(clock.id);
  }
  return ids;
}

/**
 * The clocks this turn revealed: on the frame (so player-visible now) and
 * hidden at some point during the turn — hidden when it began, or started
 * hidden by one of this turn's `start_situation_clock` calls. Covers
 * `reveal_clock` and `tick_clock` with `reveal`; a clock created already
 * visible was never hidden, so is no reveal.
 */
export function revealedClockIdsOf(
  frame: GameFrame,
  hiddenBefore: ReadonlySet<string>,
  results: readonly ToolResultLike[]
): string[] {
  const hidden = new Set([...hiddenBefore, ...clocksStartedHiddenOf(results)]);
  return frame.clocks.filter((c) => hidden.has(c.id)).map((c) => c.id);
}

/** The `reveal_lead` output fields a lead reveal reads. */
interface RevealedLeadLike {
  lead?: { id?: unknown; information?: unknown; targetSituation?: { name?: unknown } };
  discoveryMethod?: unknown;
  alreadyDiscovered?: unknown;
}

/**
 * The leads this turn's `reveal_lead` calls discovered, once each, in call
 * order. A repeat reveal (`alreadyDiscovered`) is no discovery, and an
 * envelope without the lead's id and information (an errored call) is skipped.
 */
export function leadsRevealedOf(results: readonly ToolResultLike[]): FrameLeadReveal[] {
  const leads: FrameLeadReveal[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (result.toolName !== "reveal_lead") continue;
    const output = (result.output ?? result.result) as RevealedLeadLike | undefined;
    if (!output || typeof output !== "object" || output.alreadyDiscovered) continue;
    const { lead } = output;
    if (typeof lead?.id !== "string" || typeof lead.information !== "string") continue;
    if (seen.has(lead.id)) continue;
    seen.add(lead.id);
    const name = lead.targetSituation?.name;
    leads.push({
      id: lead.id,
      information: lead.information,
      targetSituationName: typeof name === "string" ? name : null,
      discoveryMethod: typeof output.discoveryMethod === "string" ? output.discoveryMethod : null,
    });
  }
  return leads;
}

/**
 * The beats one turn commits, in order: an outcome beat per roll, then the
 * narration beat (the turn's frame itself). Outcome beats share the frame's
 * scene — party, clocks, location, image — and carry no prose of their own.
 */
export function turnBeatsOf(frame: GameFrame, resolutions: FrameResolution[]): GameFrame[] {
  const outcomes = resolutions.map(
    (resolution, n): GameFrame => ({
      ...frame,
      id: `${frame.id}-b${n}`,
      image: { ...frame.image },
      narration: "",
      beatKind: "outcome",
      resolution,
    })
  );
  return [...outcomes, frame];
}

/** The tool the GM calls to put a picture on screen mid-turn (#1291). */
const SHOW_PICTURE = showPictureTool.name;

/** What `show_picture` answers when the executor refuses the call. */
export interface ShowPictureRefusal {
  accepted: false;
  reason: string;
}

/** The turn's one accepted `show_picture`: what it shows, and its art in flight. */
interface TurnPicture {
  subject: string;
  request: PictureRequest;
}

/** `show_picture`'s own output, when `output` is one. */
function acceptedPictureOf(
  output: unknown
): { subject: string; kind: ShowPictureKind } | undefined {
  const o = output as Partial<ShowPictureOutput> | null | undefined;
  if (o?.accepted !== true || typeof o.subject !== "string" || !o.subject) return undefined;
  if (o.kind !== "character" && o.kind !== "creature" && o.kind !== "object") return undefined;
  return { subject: o.subject, kind: o.kind };
}

/**
 * The image beat for the turn's picture: the turn's scene (like an outcome
 * beat), no prose and no roll of its own, and the picture `pending` until
 * its art settles.
 */
export function pictureBeatOf(frame: GameFrame, subject: string): GameFrame {
  const { resolution: _resolution, awaiting: _awaiting, ...scene } = frame;
  return {
    ...scene,
    id: `${frame.id}-picture`,
    image: { ...frame.image },
    narration: "",
    beatKind: "image",
    picture: { image: { url: null, status: "pending" }, subject },
  };
}

/**
 * `beats` with the image beat placed before the last beat — the beat that
 * stands for the turn (the narration beat, or the paused decision) stays last.
 */
export function withPictureBeat(beats: GameFrame[], pictureBeat: GameFrame | null): GameFrame[] {
  if (!pictureBeat) return beats;
  return [...beats.slice(0, -1), pictureBeat, ...beats.slice(-1)];
}

/**
 * worldState.turnBeats with this turn's beats written in, holding beats for
 * exactly the turns still in frameHistory — a turn that aged out of the
 * history (FRAME_HISTORY_CAP) drops its beats with it.
 */
export function capTurnBeats(
  stored: unknown,
  frameHistory: GameFrame[],
  turn: number,
  beats: GameFrame[]
): StoredTurnBeats {
  const prior: StoredTurnBeats =
    stored && typeof stored === "object" && !Array.isArray(stored)
      ? (stored as StoredTurnBeats)
      : {};
  const kept = new Set(frameHistory.map((f) => String(f.turn)));
  const next: StoredTurnBeats = {};
  for (const [key, value] of Object.entries(prior)) {
    if (kept.has(key)) next[key] = value;
  }
  if (kept.has(String(turn))) next[String(turn)] = beats;
  return next;
}

/** Combat's fallback verbs, framed with stakes only in worlds that use them. */
export function combatActions(fitd: FitdConfig): GameFrame["actions"] {
  return fitd.positionEffect
    ? COMBAT_ACTIONS
    : COMBAT_ACTIONS.map(({ stakes: _stakes, ...action }) => action);
}

const COMBAT_ACTIONS: GameFrame["actions"] = [
  {
    id: "attack",
    label: "Attack",
    kind: "attack",
    hint: "Pick a target",
    stakes: { position: "risky", effect: "standard" },
    disabled: false,
  },
  {
    id: "defend",
    label: "Defend",
    kind: "custom",
    stakes: { position: "controlled", effect: "limited" },
    disabled: false,
  },
  { id: "item", label: "Item", kind: "use_item", disabled: false },
  {
    id: "flee",
    label: "Flee",
    kind: "move",
    stakes: { position: "desperate", effect: "limited" },
    disabled: false,
  },
];

/**
 * The number of the act this beat is played in, opening act 1 on first
 * play.
 *
 * Best effort, like every other act read on the GM-turn path
 * (`buildGMTurnPromptInputs` swallows its own): if act storage fails, the
 * turn still runs and commits, and the beat goes unstamped. Frame memory
 * leaves an unstamped beat out of its page and does not let it seal a
 * window (./memory.ts), so the failure costs memory that one beat, never
 * the turn.
 */
async function openActiveAct(sessionId: string): Promise<number | undefined> {
  try {
    return (await getActManager().getOrCreateActiveAct(sessionId)).actNumber;
  } catch (err) {
    console.error(
      `[frame-executor] could not open the active act for session ${sessionId}; this beat commits without an act and frame memory will leave it out of its page:`,
      err
    );
    return undefined;
  }
}

/**
 * Lay the turn's scene bands (dialogue, shop, rest) onto the projected frame.
 */
function applySceneBands(frame: GameFrame, results: ToolResultLike[]): void {
  // Persisted combat is authoritative even when this turn also produced
  // dialogue, shop, or rest output. Otherwise replay successful scene
  // changes in tool order, so an earlier band cannot hide a later one.
  const clearSceneBands = () => {
    delete frame.dialogue;
    delete frame.shop;
    delete frame.rest;
    frame.sceneType = "exploration";
  };
  for (const result of frame.combat ? [] : results) {
    const combatStart = outputOf<{ outcome?: string }>([result], "start_combat");
    const combatEnd = outputOf<{ outcome?: string }>([result], "end_combat");
    if (
      combatStart?.outcome === "combat_started" ||
      (combatEnd && ["victory", "defeat", "fled"].includes(combatEnd.outcome ?? ""))
    ) {
      clearSceneBands();
    }
    const dialogueOut = outputOf<{
      npcId: string;
      npcName: string;
      greeting: string;
      responses: string[];
      portrait?: string;
    }>([result], "start_dialogue");
    if (dialogueOut && Array.isArray(dialogueOut.responses)) {
      const dialogue: FrameDialogue = {
        npcId: dialogueOut.npcId,
        npcName: dialogueOut.npcName,
        npcPortraitUrl: dialogueOut.portrait ?? null,
        text: dialogueOut.greeting,
        responses: dialogueOut.responses.map((text, i) => ({ id: `r${i + 1}`, text })),
      };
      clearSceneBands();
      frame.dialogue = dialogue;
      frame.sceneType = "dialogue";
    }

    const shopOut = outputOf<BrowseShopOutput>([result], "browse_shop");
    if (shopOut && Array.isArray(shopOut.items)) {
      const shop: FrameShop = {
        shopName: shopOut.shopName,
        keeperName: shopOut.shopkeeperName ?? "Shopkeeper",
        keeperPortraitUrl: null,
        playerGold: shopOut.playerGold,
        flavor: "",
        items: shopOut.items.map((it) => ({
          id: it.itemId,
          name: it.name,
          price: it.price ?? 0,
          rarity: (it.rarity ?? "common") as FrameShop["items"][number]["rarity"],
          blurb: it.description ?? "",
        })),
      };
      clearSceneBands();
      frame.shop = shop;
      frame.sceneType = "shop";
    }

    const restOut = outputOf<{ summary: string }>([result], "take_rest");
    if (restOut && typeof restOut.summary === "string") {
      const rest: FrameRest = {
        haven: frame.location ?? "Camp",
        options: [],
        campEvent: restOut.summary,
      };
      clearSceneBands();
      frame.rest = rest;
      frame.sceneType = "rest";
    }
  }
}

/** The frame's action bar: GM-curated actions, or combat's fallback verbs. */
function applyActions(frame: GameFrame, results: ToolResultLike[], fitd: FitdConfig): void {
  // GM-curated affordances (#577 producer half). The executor used to
  // fill `actions` with a static per-scene-type list, so outside combat
  // the player got free text and nothing else. A `suggest_actions` call
  // wins over the static list; combat still falls back to its verbs so a
  // turn that forgets to curate is never actionless.
  const curated = outputOf<{ actions?: GameFrame["actions"] }>(results, "suggest_actions");
  if (curated?.actions?.length) {
    frame.actions = curated.actions;
  } else if (frame.sceneType === "combat" && frame.actions.length === 0) {
    frame.actions = combatActions(fitd);
  }
}

/** The fenced tool context one frame turn runs its tools and writes under. */
type FrameToolContext = ReturnType<typeof createSqliteToolContext> & { sessionId: string };

/**
 * A turn's live stream on the session chat channel: lifecycle markers and
 * narration deltas, the deltas batched to at most one publish per
 * DELTA_FLUSH_INTERVAL_MS. Publish failures are swallowed: the live preview
 * is best-effort, the turn must still resolve. Shared by a fresh turn and a
 * resumed one so both stream the same way.
 */
interface FrameTurnStream {
  publish<T>(type: string, payload: T): void;
  /** Queue a narration chunk; `onFirstProse` runs on the first non-empty one. */
  delta(chunk: string): void;
  /** Publish whatever narration is queued, now. */
  flush(): void;
  /** Stop a scheduled flush (the turn failed; nothing more goes out as prose). */
  cancel(): void;
}

function createFrameTurnStream({
  sessionId,
  requestId,
  turnToken,
  onFirstProse,
}: {
  sessionId: string;
  requestId: string;
  turnToken: string;
  onFirstProse?: () => void;
}): FrameTurnStream {
  const channel = frameChatChannel(sessionId);
  const publish = <T>(type: string, payload: T): void => {
    try {
      getEventBus().publish(
        channel,
        createEvent(type, channel, payload, { type: "server" }, sessionId)
      );
    } catch (err) {
      console.warn(`[frame-executor] failed to publish ${type}:`, err);
    }
  };

  let pendingDelta = "";
  let lastFlushAt = 0;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let sawProse = false;

  const cancel = (): void => {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  };
  const flush = (): void => {
    cancel();
    if (!pendingDelta) return;
    const payload: FrameNarrationDeltaPayload = { requestId, turnToken, delta: pendingDelta };
    pendingDelta = "";
    lastFlushAt = Date.now();
    publish(FrameStreamEventTypes.NARRATION_DELTA, payload);
  };
  const delta = (chunk: string): void => {
    if (!sawProse && chunk) {
      sawProse = true;
      onFirstProse?.();
    }
    pendingDelta += chunk;
    if (flushTimer) return;
    const elapsed = Date.now() - lastFlushAt;
    if (elapsed >= DELTA_FLUSH_INTERVAL_MS) flush();
    else flushTimer = setTimeout(flush, DELTA_FLUSH_INTERVAL_MS - elapsed);
  };

  return { publish, delta, flush, cancel };
}

/**
 * The frame GM's system prompt, split by cache lifetime (#907), plus the
 * game snapshot it was built from. Shared by a fresh turn and a resumed one,
 * so NARRATE after a DECIDE pause reads the same prompt RESOLVE did.
 */
async function frameSystemPrompt({
  sessionId,
  session,
  ctx,
  worldPackId,
  fitd,
  framingContext,
}: {
  sessionId: string;
  session: SessionState;
  ctx: FrameToolContext;
  worldPackId: string | undefined;
  fitd: FitdConfig;
  framingContext: FramingContext | null;
}): Promise<{
  stableSystem: string;
  perTurnSystem: string;
  fullSystemPrompt: string;
  snapshot: ReturnType<typeof buildGameSnapshot>;
}> {
  // ── Prompt kit (mirrors /api/chat's assembly) ───────────────────────
  // Without these the dynamic prompt slab renders empty and the GM is
  // blind to party/time/location/clocks/world — while the gameplay
  // phase prompt claims they're "already injected" (audit gap #2).
  let worldSummaryMarkdown: string | null = null;
  if (worldPackId) {
    try {
      worldSummaryMarkdown = await getWorldSummary(worldPackId, ctx);
    } catch {
      // Fall back to agent loading via tools.
    }
  }

  // Same derivation the chat path runs — roster, companion states, act
  // count, story pages, pacing. Before this the frame GM had no narrative
  // memory across act breaks, could not see companion loyalty or mood, and
  // did not know the party's own names; docs/frame-loop-audit.md §1 rows
  // 5-8. Sharing the call is what keeps the two transports from drifting
  // apart again.
  // The pack feeds the current location's facts (#1291 S2). The manager
  // caches parsed packs by revision, so this is not a re-parse per turn.
  let worldPack: WorldContentPack | null = null;
  if (worldPackId) {
    try {
      worldPack = (await ctx.worldPacks.get(worldPackId)) as WorldContentPack | null;
    } catch {
      // No location facts — the GM can still look the location up.
    }
  }
  const { actorSheet, sceneFacts, ...promptInputs } = await buildGMTurnPromptInputs(
    sessionId,
    session as unknown as Record<string, unknown>,
    { worldPack }
  );
  // Actor sheet + location facts, so RESOLVE needn't spend steps on
  // get_character / quick_research. Turn-varying: per-turn block only.
  const turnFactsBlock = formatTurnFacts({ actorSheet, sceneFacts });

  const { staticPart, dynamicPart } = await buildSystemPromptParts({
    sessionId,
    worldPackId,
    phase: "gameplay",
    ...promptInputs,
    playMode: session.playMode ?? undefined,
    sessionSnapshot: session as unknown as Record<string, unknown>,
    worldSummary: worldSummaryMarkdown,
    framingContext,
  });

  // Compact "now" block: the snapshot formatter in the prompt kit
  // doesn't surface the location pointer or clock ids, and the GM
  // needs clock ids for `autoTickClockIds`.
  const snapshot = buildGameSnapshot(sessionId);
  const nowLines: string[] = [];
  if (snapshot) {
    nowLines.push(`- Time: ${snapshot.time.formatted}`);
    nowLines.push(`- Party location id: ${snapshot.currentLocationId ?? "unset"}`);
    if (snapshot.clocks.length > 0) {
      nowLines.push(
        `- Active clocks: ${snapshot.clocks
          .map(
            (c) =>
              `${c.name} (id: ${c.id}, ${c.filled}/${c.segments}${c.paused ? ", paused" : ""}${c.playerVisible ? "" : ", hidden"})`
          )
          .join("; ")}`
      );
    }
  }

  // The "now" block is per-turn (time, location, live clock ids), so it
  // rides in the dynamic half rather than the cached static one. Kept out
  // of frameInstruction below, which must stay byte-stable for the session
  // so Anthropic can cache it.
  const nowBlock = nowLines.length > 0 ? ["Current frame state:", ...nowLines].join("\n") : "";

  const frameInstruction = [
    "",
    "## FRAME TURN MODE",
    "A turn has three parts. First RESOLVE the player's action: make the",
    "tool calls it needs — rolls, state changes, clocks — and write no",
    "player-facing prose while you do. Nothing you write between tool calls",
    "reaches the player. When the action is resolved, stop. You will then",
    "be asked for the narration beat separately, with the results in front",
    "of you, and after it to record the turn (the player's next moves,",
    "pacing, notes and time).",
    "",
    "Keep the world moving:",
    ...(fitd.clockAutoTick
      ? [
          "- On partial/failure outcomes pass `autoTickClockIds` (the clock",
          "  ids below) to `roll_test` so situation clocks advance.",
        ]
      : [
          "- Rolls don't advance clocks in this world: call `tick_clock`",
          "  (the clock ids below) when an outcome should move one.",
        ]),
    "- Clocks marked `hidden` exist only on your side: call",
    "  `reveal_clock` the moment your narration surfaces that threat or",
    "  deadline to the players, so it appears on their HUD.",
    "- Outside combat, when the party moves somewhere new, call",
    "  `set_party_location` with the destination location id so the scene",
    "  panel follows. Combat stays at its current location: while that tool",
    "  is unavailable, do not move the party to another location.",
  ].join("\n");

  // The system prompt split by cache lifetime (#907). `stable` is the
  // pinned slab plus the frame-turn instructions — both fixed for the
  // session, so the transport puts the Anthropic cache breakpoint there and
  // every later turn reuses that prefix. `perTurn` is the state/history
  // snapshot plus the "now" block and the turn facts (actor sheet, current
  // location), which change each turn and are never cached. They must NOT be concatenated into one block, or the whole
  // thing would change every turn and cache nothing.
  const stableSystem = `${staticPart}\n\n${frameInstruction}`;
  const perTurnSystem = [dynamicPart, nowBlock, turnFactsBlock].filter(Boolean).join("\n\n");
  // The whole prompt the model actually sees, for the training corpus.
  const fullSystemPrompt = perTurnSystem ? `${stableSystem}\n\n${perTurnSystem}` : stableSystem;

  return { stableSystem, perTurnSystem, fullSystemPrompt, snapshot };
}

/**
 * Conversation memory: the played frames in the replay window as alternating
 * user / assistant messages. The caller appends the current input.
 */
function frameMemoryMessages(worldState: Record<string, unknown>): HostGMTurnMessage[] {
  // Conversation memory: replay the last FRAME_REPLAY_WINDOW played
  // frames as alternating user (stored player input) / assistant (the
  // frame's narration) turns, then the current input. Without this the
  // model got exactly one user message per turn and had zero recall of
  // turn N-1 (audit gap #3 / §5). Beats older than the window reach the
  // GM as story pages in the system prompt instead (./memory.ts).
  const priorFrames = Array.isArray(worldState.frameHistory)
    ? (worldState.frameHistory as GameFrame[]).slice(-FRAME_REPLAY_WINDOW)
    : [];
  const messages: HostGMTurnMessage[] = [];
  for (const past of priorFrames) {
    if (!past.narration) continue;
    messages.push({ role: "user", content: replayInputOf(past) });
    // The resolution summary rides along so the GM remembers the
    // mechanical beat (including post-narration pushes, which upgrade
    // the tier after the turn already resolved).
    const resolutionNote = past.resolution ? `\n\n[resolution: ${past.resolution.summary}]` : "";
    messages.push({ role: "assistant", content: `${past.narration}${resolutionNote}` });
  }
  return messages;
}

/**
 * The turn port a fresh turn and a resumed one both use when the caller
 * injects none: RESOLVE on the orchestrator role, NARRATE on gm-narrator.
 * One definition, so a resumed turn never narrates on a different model.
 */
function defaultTurnPort(): HostGMTurnPort {
  return createApiSdkGMTurnPort({
    resolve: getModel(undefined, "orchestrator"),
    narrate: getModel(undefined, "gm-narrator"),
  });
}

/**
 * Run one GM turn for the session and return the next frame with the beats
 * it committed (one outcome beat per roll, then the narration beat).
 * Throws on unknown session ("Session not found: …") and on credential
 * resolution failures (surface as 503 in the route).
 */
export async function runFrameTurn(
  sessionId: string,
  input: FrameTurnInput,
  options: FrameTurnOptions = {}
): Promise<FrameTurnResult> {
  return executeFrameTurn(sessionId, input, options);
}

/**
 * A STAKES-paused turn picking up after its held roll ran (#577 S4): the
 * pause it continues, the roll's result, and the beat the player answered.
 */
interface FrameTurnContinuation {
  pending: PendingTurnStakes;
  rollResult: PendingTurnToolResult;
  /** The pause's stakes beat, answered: its `awaiting` is dropped. */
  stakesBeat: GameFrame;
}

/** The instruction a continuation's RESOLVE runs under, after the roll record. */
export const CONTINUATION_PROMPT =
  "The roll above has been made. Apply its consequences with tools; do not roll it again.";

/**
 * One GM turn: RESOLVE (with the STAKES hold and DECIDE pause the options
 * ask for), then NARRATE, BOOKKEEP and the commit. With `continuation`, the
 * turn is a STAKES pause resuming after its roll: RESOLVE reads the roll's
 * record instead of rolling, nothing is held, and the commit (or a new
 * DECIDE pause) replaces the stored pause.
 */
async function executeFrameTurn(
  sessionId: string,
  input: FrameTurnInput,
  options: FrameTurnOptions,
  continuation?: FrameTurnContinuation
): Promise<FrameTurnResult> {
  // Player-facing timings (#873): both frame.ms_* turn-span attributes
  // anchor here, the moment the turn starts executing.
  const turnStartedAt = performance.now();

  // `sessionId` on the context: the AI SDK tool adapter overrides every
  // tool input's sessionId with it (kills fabricated placeholder ids),
  // and the onSessionStart hook requires it.
  // Frame memory replays prose, not loaded skill bodies. Start each turn with
  // no satisfied prerequisites; load_skill's postTool admits same-turn retries.
  const unfencedCtx = createSqliteToolContext();
  const ctx = {
    ...createSqliteToolContext({ writeFence: options.writeFence }),
    sessionId,
    abortSignal: options.signal,
    loadedSkills: new Set<string>(),
  };
  let session = await ctx.sessions.get(sessionId);
  if (!session) {
    throw new Error(`Session not found: ${sessionId}`);
  }

  // Resolve the models before anything below writes: a missing credential
  // throws here, so a turn that cannot reach a model leaves no trace (no
  // onSessionStart lifecycle flag, no opened act) and the route can settle it
  // as a plain failure the player retries once a connection is set.
  const turnPort = options.turnPort ?? defaultTurnPort();

  const worldPackId = session.worldPackId ?? undefined;
  // Which parts of the FitD layer this world uses: the prompt, the
  // resolution card and the fallback actions follow it
  const rules = (await ctx.getRules(session)) as RulesContext;
  const fitd = getFitd(rules);

  // Deterministic `onSessionStart` lifecycle hook — the same hook the
  // chat route runs on turn 1. It is the ONLY thing that ever sets
  // `currentLocationId`, primes active-situation clocks, and yields the
  // turn-1 framing context + scene card. The frame path used to skip it
  // entirely → location "Unknown", empty clocks, no pack art
  // (frame-loop audit 2026-06-10, gap #1). Guard: skip the call once
  // the lifecycle flag is committed — the hook itself is idempotent
  // (re-firing returns `{ ran: false }` without writing); the flag
  // check just avoids redundant per-turn work.
  // A continuation's turn already ran the hook before it paused; its
  // framing and opening art ride on the pause.
  let framingContext: FramingContext | null = continuation?.pending.opening?.framingContext ?? null;
  let openingImageUrl: string | undefined = continuation?.pending.opening?.imageUrl;
  const lifecycleCompleted = Boolean(
    (session.worldState as { lifecycle?: { onSessionStart?: { completedAt?: string } } } | null)
      ?.lifecycle?.onSessionStart?.completedAt
  );
  if (worldPackId && !lifecycleCompleted && !continuation) {
    try {
      const hookResult = await runOnSessionStart(ctx, { worldPackId });
      if (hookResult.ran) {
        const ran = hookResult as OnSessionStartRanResult;
        framingContext = ran.framingContext;
        openingImageUrl = ran.sceneCard.imageUrl;
        console.log(
          `[frame-executor:onSessionStart] session=${sessionId} ran=true location=${ran.currentLocationId} resolvedFrom=${ran.resolvedFrom} clocks=${ran.startedClocks.length}`
        );
        // Refresh so the prompt snapshot + projection see the
        // deterministic state (currentLocationId, activeClocks).
        const refreshed = await ctx.sessions.get(sessionId);
        if (refreshed) session = refreshed;
      } else {
        console.log(
          `[frame-executor:onSessionStart] session=${sessionId} ran=false reason=${hookResult.reason}`
        );
      }
    } catch (err) {
      // Don't let a hook failure break the turn — log and continue
      // with the pre-hook state (mirrors the chat route's handling).
      console.error(
        "[frame-executor:onSessionStart] hook threw, continuing with pre-hook state",
        err
      );
    }
  }

  // Frame play takes part in the act system the way chat does: the active
  // act is opened on first play (the chat client does it on mount via
  // GET /acts/active). The beat committed below is stamped with it, which
  // is what lets frame memory page beats without folding two acts into
  // one story page (./memory.ts). Best effort: see openActiveAct.
  // A continuation keeps the act its paused turn was stamped with.
  const actNumber = continuation
    ? continuation.stakesBeat.actNumber
    : await openActiveAct(sessionId);

  // Monotonic frame counter, persisted in the session's worldState bag. A
  // continuation commits under its paused turn's number: the pause did not
  // advance the counter, so the turn still advances it by exactly one.
  const worldState = (session.worldState ?? {}) as Record<string, unknown>;
  const turn =
    continuation?.pending.turn ??
    (typeof worldState.frameTurn === "number" ? worldState.frameTurn : 0) + 1;
  // What RESOLVE already did before this run: the paused turn's results and
  // the held roll, in call order. Empty on a fresh turn.
  const priorResults: ToolResultLike[] = continuation
    ? [...continuation.pending.toolResults, continuation.rollResult]
    : [];

  // The clocks hidden before the GM acts: any of them on the projected
  // frame afterwards was revealed this turn (frame.revealedClockIds).
  const hiddenClocksBefore = hiddenClockIdsOf(session);
  for (const id of continuation?.stakesBeat.revealedClockIds ?? []) hiddenClocksBefore.add(id);

  const { stableSystem, perTurnSystem, fullSystemPrompt, snapshot } = await frameSystemPrompt({
    sessionId,
    session,
    ctx,
    worldPackId,
    fitd,
    framingContext,
  });

  // The opening turn has no player line: the GM reads the opening prompt.
  const isOpening = input.opening === true;
  const userText = isOpening ? OPENING_TURN_PROMPT : input.text;
  const messages = frameMemoryMessages(worldState);
  messages.push({ role: "user", content: userText });
  if (continuation) {
    // The paused RESOLVE transcript is gone (host-turn.ts): restate what
    // ran, the roll included, and have RESOLVE apply the roll's
    // consequences without rolling it again.
    messages.push({ role: "assistant", content: resolvedRecord(priorResults) });
    messages.push({ role: "user", content: CONTINUATION_PROMPT });
  }

  // The active tool list is keyed on the CURRENT phase and recomputed from
  // session state on every provider step: resolveActiveToolNames re-reads
  // session.combat?.active and returns the combat hot set when a fight is live,
  // otherwise the exploration hot set (~30 tools each, #907 lever 2 — the old
  // per-phase exploration set was ~50 tools / ~12.3K tokens, ~57% of the cached
  // prefix). While the phase is unchanged the list is byte-identical step to
  // step (same names, same order), so the Anthropic tool-prefix cache holds for
  // the whole run of same-phase steps. A mid-turn transition (a start_combat
  // flips to combat, an end_combat back to exploration) costs exactly one
  // tools-prefix cache miss — accepted, because transitions are rare.
  //
  // We still REGISTER the bounded exploration∪combat union with the transport
  // (`tools`), so a mid-turn transition's new-phase names are already registered
  // and dispatch the instant the phase flips — the frame GM prompt drives
  // start_combat → roll_initiative → attack → end_combat inside ONE turn, and
  // each of those becomes reachable as soon as start_combat flips the flag. Only
  // what is ADVERTISED to the model each step narrows to the current phase; the
  // SDK executes any registered tool a step returns (ai@6 resolves tool calls
  // against the full `tools` map, not the per-step activeTools view). The union
  // never exposes world-gen, and tools the world can't use (stress spends, say)
  // are never registered, so they can never enter the active set.
  //
  // `show_picture` (#1291) is RESOLVE's in every phase: registered here and
  // advertised on every RESOLVE step, never offered to BOOKKEEP. The tool
  // only records the GM's choice; `executeTool` below turns the turn's
  // first accepted call into the image beat.
  const tools = [
    ...getToolDefinitionsForPhases(allSharedTools, ["exploration", "combat"], fitd),
    showPictureTool,
  ];
  const resolveActiveToolNames = async (): Promise<string[]> => {
    const current = await ctx.sessions.get(sessionId);
    const phase: GamePhase = current?.combat?.active ? "combat" : "exploration";
    // The bookkeeping tools wait for BOOKKEEP, after the narration.
    return [
      ...getActiveToolDefinitions(tools, phase, fitd)
        .map((definition) => definition.name)
        .filter((name) => !isBookkeepingTool(name)),
      SHOW_PICTURE,
    ];
  };

  // ── Streaming plumbing (createFrameTurnStream) ──────────────────────
  // When the first non-empty narration delta reached the stream — the
  // player-facing "words appear" moment. Stays null on a turn that never
  // streamed prose, and the attribute is then left off the turn span.
  let msToFirstNarration: number | null = null;
  const turnToken = randomUUID();
  const requestId = options.requestId ?? turnToken;
  const stream = createFrameTurnStream({
    sessionId,
    requestId,
    turnToken,
    onFirstProse: () => {
      msToFirstNarration = performance.now() - turnStartedAt;
      // Prose only starts once RESOLVE is over: release the held beats
      // first so none of them lands behind the narration.
      publishSettledBeats(true);
    },
  });
  const publishStreamEvent = stream.publish;

  // ── Live outcome beats (#863 Phase 1, S1b) ──────────────────────────
  // Each roll's outcome beat goes out as soon as its resolution is final,
  // instead of only at commit. The live index is the committed beat's index
  // (`${frame.id}-b${index}`): the same resolutionsOf parse, over the same
  // results, in the same call order. Every tool call takes a slot in call
  // (= invocation) order; beats are parsed from the settled prefix of those
  // slots, so a call that settles early waits for the ones started before
  // it. A failed roll whose RESIST offer depends on harm later in the turn
  // (#988) holds its beat, and every beat after it, until that harm lands
  // or RESOLVE ends: the first NARRATE delta releases whatever is held,
  // because NARRATE has no tools and no later harm can land, so every beat
  // reaches the player before any prose (#863 Phase 1, S2). Anything still
  // held at commit (a turn that streamed no prose) goes out from the
  // committed parse, before FRAME_TURN_FINISHED. An errored envelope yields no resolution
  // and takes no index; a throwing tool settles with nothing and rethrows
  // unchanged.
  const liveParty = snapshot?.characters;
  const rollUnder = isRollUnder(rules);
  // A continuation's roll already ran: its slot is settled from the start,
  // so its outcome beat goes out live with the first publish.
  const liveSlots: Array<ToolResultLike | null | undefined> = [...priorResults];
  let beatIndex = 0;
  const publishBeat = (resolution: FrameResolution): void => {
    publishStreamEvent<FrameBeatCommittedPayload>(FrameStreamEventTypes.BEAT_COMMITTED, {
      requestId,
      turnToken,
      turn,
      index: beatIndex++,
      resolution,
    });
  };
  /** `final`: RESOLVE has ended, so a beat waiting on later harm is final too. */
  const publishSettledBeats = (final = false): void => {
    const firstPending = liveSlots.indexOf(undefined);
    const settled = (firstPending === -1 ? liveSlots : liveSlots.slice(0, firstPending)).filter(
      (slot): slot is ToolResultLike => slot != null
    );
    let entries: RollEntry[];
    let resolutions: FrameResolution[];
    try {
      entries = rollEntriesOf(settled);
      resolutions = resolutionsOf(settled, liveParty, fitd, rollUnder);
    } catch (err) {
      console.warn("[frame-executor] could not parse a live outcome:", err);
      return;
    }
    while (beatIndex < resolutions.length) {
      if (!final && awaitsLaterHarm(settled, entries[beatIndex], liveParty, fitd)) return;
      publishBeat(resolutions[beatIndex]);
    }
  };
  /** At commit: every beat still held goes out, from the committed parse. */
  const publishRemainingBeats = (committed: FrameResolution[]): void => {
    while (beatIndex < committed.length) publishBeat(committed[beatIndex]);
  };
  // Scene art starts at the turn's start and as soon as the party moves,
  // not at commit: the frame then often ships with its art `ready`. Detached
  // and fire-and-forget — RESOLVE and narration never wait on it. Like the
  // commit's request, it settles outside this turn's write fence.
  const prefetchArt = (locationId: string | null | undefined): void =>
    prefetchSceneArt(
      { ...unfencedCtx, sessionId },
      { sessionId, worldPackId: worldPackId ?? null, locationId: locationId ?? null }
    );
  // ── Picture (#1291) ──────────────────────────────────────────────────
  // The turn's first accepted `show_picture` starts its art now, detached,
  // and becomes the image beat at commit; its outcome is stored onto the
  // beat once the beat is, and announced by the beat's id. Nothing waits on
  // it — not NARRATE, not the commit — and a failed picture is never an error.
  let picture: TurnPicture | null = null;
  const pictureCtx = { ...unfencedCtx, sessionId };
  const takePicture = (output: unknown): unknown => {
    const asked = acceptedPictureOf(output);
    if (!asked) return output;
    if (picture) {
      return { accepted: false, reason: "one picture per turn" } satisfies ShowPictureRefusal;
    }
    if (!pictureArtAvailable(pictureCtx, sessionId)) {
      return { accepted: false, reason: "no art configured" } satisfies ShowPictureRefusal;
    }
    picture = {
      subject: asked.subject,
      request: requestPicture(pictureCtx, { sessionId, ...asked }),
    };
    return output;
  };
  /** The image beat for this turn's picture, if one was accepted. */
  const pictureBeat = (frame: GameFrame): GameFrame | null =>
    picture ? pictureBeatOf(frame, picture.subject) : null;
  /** Once the beats are stored: settle the picture onto its beat. */
  const settlePicture = (stored: readonly GameFrame[]): void => {
    const beat = stored.find((b) => b.beatKind === "image");
    if (picture && beat) picture.request.settle(beat.id);
  };

  const executeTool: HostGMTurnToolExecutor = async (call) => {
    const run = options.executeTool ? options.executeTool(call) : call.execute();
    const toolName = call.tool.name;
    const slot = liveSlots.push(undefined) - 1;
    try {
      const executed = await run;
      // Decided after the call settles, synchronously: of two calls in one
      // step, exactly one is accepted.
      const result = toolName === SHOW_PICTURE ? takePicture(executed) : executed;
      liveSlots[slot] = { toolName, output: result };
      if (toolName === "set_party_location") {
        const moved = (result as Partial<SetPartyLocationOutput> | null)?.currentLocationId;
        prefetchArt(typeof moved === "string" ? moved : null);
      }
      return result;
    } catch (err) {
      liveSlots[slot] = null;
      throw err;
    } finally {
      publishSettledBeats();
    }
  };

  // Hoisted so the catch can close the spans on the throw path — an
  // unclosed span shows as "stuck open" in Langfuse forever.
  let turnSpan: ReturnType<typeof startChatTurnSpan> | null = null;
  let projectionSpan: ReturnType<typeof startChildSpan> | null = null;
  let commitSpan: ReturnType<typeof startChildSpan> | null = null;
  let trainingTurn: TrainingTurnHandle | null = null;

  publishStreamEvent<FrameTurnStartedPayload>(FrameStreamEventTypes.TURN_STARTED, {
    requestId,
    turnToken,
    turn,
  });

  try {
    // Frame turns were invisible to tracing: /api/chat has wrapped every
    // turn in an OTel span since cc-2.18, but the surface players actually
    // play produced nothing in Langfuse. Same span name, so both
    // transports land in one view.
    // Without this the frame path emits no CHAT_TURN_STARTED, so every
    // gameplay_events row it produces lands with turn_id = NULL and the
    // export pipeline cannot group it. The corpus has been collecting
    // from the path players don't use.
    trainingTurn = startTrainingTurn(ctx, {
      sessionId,
      systemPrompt: fullSystemPrompt,
      transport: "frame",
      messageCount: messages.length,
      worldPackId,
      activeActNumber: actNumber,
    });

    turnSpan = startChatTurnSpan(sessionId, {
      "chat.phase": "gameplay",
      "chat.transport": "frame",
      "frame.turn": turn,
      ...(worldPackId ? { "chat.world_pack_id": worldPackId } : {}),
    });

    // The player's action in, the committed narration out — recorded on
    // the chat:turn observation AND at trace level so the Langfuse trace
    // list shows them instead of `Input: undefined`. The input lands at
    // open so a turn that dies mid-flight still shows what the player
    // asked; the output waits for the committed narration below.
    setSpanIO(turnSpan.span, { input: userText });
    setTraceIO(turnSpan.span, { input: userText });

    // This is the only active turn transport. The fixed API adapter preserves
    // current behavior while exposing the host-owned port that #666 can later
    // implement behind the request identity and cancellation boundary.
    // runInContext activates the chat:turn span for the duration of the turn,
    // so the port's frame:resolve / frame:model_step / frame:tool / frame:narrate
    // child spans parent to it instead of starting new root traces.
    // A continuation already answered its stakes: nothing is held again.
    const stakesPolicy = continuation ? undefined : options.stakesConfirm;
    prefetchArt((session as { currentLocationId?: string }).currentLocationId);
    const turnResult = await turnSpan.runInContext(() =>
      turnPort.run({
        system: { stable: stableSystem, perTurn: perTurnSystem },
        messages,
        tools,
        resolveActiveToolNames,
        toolContext: ctx,
        executeTool,
        signal: options.signal,
        stepCap: FRAME_GM_STEP_CAP,
        stream: { delta: stream.delta, flush: stream.flush },
        turn,
        bookkeep: {
          toolNames: BOOKKEEPING_TOOLS,
          prompt: buildBookkeepPrompt({ positionEffect: fitd.positionEffect }),
        },
        ...(stakesPolicy
          ? {
              // STAKES: hold the first unstaked roll the policy matches.
              holdToolCall: (call: HostGMHoldCandidate) => {
                const gate = stakesGateOf({
                  toolName: call.toolName,
                  input: call.input,
                  priorToolNames: call.priorToolNames,
                  policy: stakesPolicy,
                  staked: options.staked === true,
                  positionEffect: fitd.positionEffect,
                });
                if (gate === "pass") return false;
                // Only a party member's roll is the player's to confirm.
                if (!rollActorOf(call.toolName, call.input, liveParty ?? [])) return false;
                if (gate === "skipped") {
                  turnSpan?.span.setAttributes({ "frame.stakes_skipped": true });
                  return false;
                }
                return true;
              },
            }
          : {}),
        ...(options.pauseForDecisions
          ? {
              // DECIDE: the turn's last roll offers a push or resist.
              pauseAfterResolve: (resolved: readonly HostGMTurnStep[]) =>
                decisionKindOf(
                  resolutionsOf(
                    [...priorResults, ...resultsOf([...resolved])],
                    liveParty,
                    fitd,
                    rollUnder
                  ).at(-1)
                ) !== undefined,
            }
          : {}),
      })
    );
    const { steps, narration, finishReason, outcome } = turnResult;
    // BOOKKEEP's steps (none on a paused turn or a port without it; on a
    // failed BOOKKEEP, the steps that ran before the failure — the frame
    // keeps their results and the fallback actions fill in the rest).
    const bookkeeping = turnResult.paused ? [] : (turnResult.bookkeeping ?? []);
    const toolsUsed = [
      ...turnResult.toolsUsed,
      ...bookkeeping.flatMap((step) => step.toolCalls.map((call) => call.toolName)),
    ];

    // ── Merge turn artifacts onto the state projection ────────────────
    // Child spans parent to whatever context is active when they START,
    // and runInContext only wrapped the port run above — so each OFFER
    // span opens inside it to land under chat:turn. The awaited work
    // itself needs no active context.
    projectionSpan = turnSpan.runInContext(() =>
      startChildSpan("frame:projection", { "frame.phase": "OFFER" })
    );
    const frame = await projectGameFrame(sessionId, { turn });
    if (!frame) {
      // The catch closes the still-open projection span with this error.
      throw new Error(`Session disappeared during turn: ${sessionId}`);
    }
    endChildSpan(projectionSpan, "ok");
    projectionSpan = null;

    // The turn's RESOLVE results: a continuation's prior results and roll
    // first, then this run's.
    const results = [...priorResults, ...resultsOf(steps)];
    if (continuation) {
      // Same frame id the stakes beat was cut from, so every beat of the
      // turn keeps `${id}-…`.
      frame.id = continuation.stakesBeat.id.replace(/-stakes$/, "");
    }
    // RESOLVE's results, then BOOKKEEP's: the frame reads both, the outcome
    // beats only RESOLVE's (bookkeeping rolls nothing).
    const frameResults = [...results, ...resultsOf(bookkeeping)];
    // Before the beats are cut, so every beat of the turn carries it.
    frame.revealedClockIds = revealedClockIdsOf(frame, hiddenClocksBefore, frameResults);
    frame.leadsRevealed = leadsRevealedOf(frameResults);

    applySceneBands(frame, frameResults);

    // Every roll is its own outcome beat; the narration beat (this frame)
    // keeps the last one so a client that reads only `frame` still shows it.
    const resolutions = resolutionsOf(results, frame.party, fitd, isRollUnder(rules));
    const lastResolution = resolutions.at(-1);
    if (lastResolution) {
      frame.resolution = lastResolution;
    }

    frame.narration = narration || "The moment passes in silence.";
    // Stored alongside the frame so frameHistory replays as real
    // user/assistant conversation memory on later turns. The opening turn
    // has no player line: it replays as OPENING_TURN_PROMPT instead.
    if (!isOpening) {
      frame.playerInput = userText;
      // A continuation credits the line to whoever the stakes beat named.
      const playerCharacterId =
        continuation?.stakesBeat.playerCharacterId ?? humanPlayerCharacterIdOf(session);
      if (playerCharacterId !== undefined) frame.playerCharacterId = playerCharacterId;
    }
    if (actNumber !== undefined) frame.actNumber = actNumber;
    applyActions(frame, frameResults, fitd);

    // Turn-1 scene art from the hook's deterministic scene card — it
    // reads the world-media DB, which covers packs whose location art
    // isn't in the compiled JSON `images` field (the projection's only
    // source).
    if (openingImageUrl && frame.image.status !== "ready") {
      frame.image = { url: openingImageUrl, status: "ready" };
    }
    // The answered stakes beat leads a continuation's committed beats: it
    // waits on nothing now, and shares the frame's scene slot.
    const answeredBeats = (): GameFrame[] => {
      if (!continuation) return [];
      const { awaiting: _answered, ...beat } = continuation.stakesBeat;
      return [{ ...beat, image: { ...frame.image } }];
    };
    const opening = framingContext
      ? {
          opening: {
            framingContext,
            ...(openingImageUrl ? { imageUrl: openingImageUrl } : {}),
          },
        }
      : {};
    /** Write the turn's state, refusing if a continued pause was replaced. */
    const writeWorld = (apply: (currentWorld: SessionWorldState) => SessionWorldState) =>
      ctx.sessions.mutate(sessionId, (current) => {
        const currentWorld = current.worldState ?? {};
        if (
          continuation &&
          currentWorld.pendingTurn?.requestId !== continuation.pending.requestId
        ) {
          throw new Error(
            `Turn ${turn} is no longer paused on request ${continuation.pending.requestId}`
          );
        }
        current.worldState = apply(currentWorld);
      });

    if (turnResult.paused && turnResult.held) {
      // ── STAKES: pause before the roll (#577 S4) ─────────────────────
      // RESOLVE held its first roll unexecuted and stopped; NARRATE and
      // BOOKKEEP did not run. The turn is saved as worldState.pendingTurn
      // with the call verbatim, and its one beat is the stakes card the
      // player answers: Roll runs `held`, Rethink drops the pause. Nothing
      // before the roll changed state (the gate only holds after read-only
      // tools), so frameTurn does not move.
      const held = turnResult.held;
      // The stakes beat is the pause's only beat, so a picture taken before
      // the held roll is dropped; the continued RESOLVE may show one again.
      (picture as TurnPicture | null)?.request.abandon();
      picture = null;
      const awaiting = buildStakesAwaiting(
        held,
        rollActorOf(held.toolName, held.input, frame.party),
        isOpening ? "The opening scene" : userText
      );
      frame.narration = "";
      const stakesBeat: GameFrame = {
        ...frame,
        id: `${frame.id}-stakes`,
        image: { ...frame.image },
        narration: "",
        beatKind: "stakes",
        awaiting,
      };
      const { beats } = FrameTurnBeatsSchema.parse({ turn, beats: [stakesBeat] });
      const pendingTurn = PendingTurnSchema.parse({
        turn,
        phase: "stakes",
        requestId,
        awaiting,
        held: { toolCallId: held.toolCallId, toolName: held.toolName, input: held.input },
        beats,
        // What actually ran: the held call and any after it only got the stub.
        toolResults: results
          .filter((r) => !isHeldStub(r.output ?? r.result))
          .map(pendingToolResultOf),
        ...opening,
      });

      commitSpan = turnSpan.runInContext(() =>
        startChildSpan("frame:commit", { "frame.phase": "STAKES" })
      );
      await ctx.sessions.mutate(sessionId, (current) => {
        current.worldState = { ...(current.worldState ?? {}), pendingTurn };
      });
      endChildSpan(commitSpan, "ok");
      commitSpan = null;
      // Any outcome beat (none: the held call is the turn's first roll),
      // then the stakes beat itself.
      publishRemainingBeats(resolutions);
      publishStreamEvent<FrameStakesBeatPayload>(FrameStreamEventTypes.STAKES_BEAT, {
        requestId,
        turnToken,
        turn,
        beat: beats[0],
      });

      publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
        requestId,
        turnToken,
        turn,
        status: "ok",
      });
      trainingTurn?.finish({
        outcome,
        finishReason,
        stepCount: steps.length,
        stepCap: FRAME_GM_STEP_CAP,
        toolsUsed,
      });
      turnSpan.span.setAttributes({
        "chat.steps": steps.length,
        "chat.finish_reason": finishReason,
        "chat.tools_used": toolsUsed.join(",") || "(none)",
        "chat.turn_outcome": outcome,
        "frame.paused": awaiting.kind,
        "frame.ms_to_frame": Math.round(performance.now() - turnStartedAt),
      });
      endChatTurnSpan(turnSpan.span, "ok");
      return { frame: beats[0], beats };
    }

    if (turnResult.paused) {
      // ── DECIDE: pause the turn (#863 Phase 1, S3) ───────────────────
      // NARRATE did not run. The outcome beats so far are the turn's
      // result; the last carries the decision. They are saved as
      // worldState.pendingTurn — not frameHistory, which keeps one entry per
      // committed turn — and the turn commits when resumePendingTurn runs.
      const awaiting = awaitingFor(lastResolution, frame);
      if (!awaiting) {
        throw new Error(`Turn ${turn} paused on a roll that offers no decision`);
      }
      frame.narration = "";
      const outcomeBeats = turnBeatsOf(frame, resolutions).slice(0, -1);
      outcomeBeats[outcomeBeats.length - 1] = {
        ...outcomeBeats[outcomeBeats.length - 1],
        awaiting,
      };
      // The picture waits with the pause, just before the decision beat; a
      // resume commits it with the rest.
      const { beats } = FrameTurnBeatsSchema.parse({
        turn,
        beats: withPictureBeat([...answeredBeats(), ...outcomeBeats], pictureBeat(frame)),
      });
      const pendingTurn = PendingTurnSchema.parse({
        turn,
        phase: "decide",
        requestId,
        awaiting,
        beats,
        toolResults: results.map(pendingToolResultOf),
        // Turn 1 ran onSessionStart; the hook will not run again, so its
        // framing and opening art ride on the pause for the resume.
        ...opening,
      });

      commitSpan = turnSpan.runInContext(() =>
        startChildSpan("frame:commit", { "frame.phase": "DECIDE" })
      );
      // The same revision-checked write a committed turn makes, under the
      // turn's fence. frameTurn does not move: the turn is not over. A
      // continuation's DECIDE pause replaces its STAKES pause.
      await writeWorld((currentWorld) => ({ ...currentWorld, pendingTurn }));
      endChildSpan(commitSpan, "ok");
      commitSpan = null;
      settlePicture(beats);
      publishRemainingBeats(resolutions);

      publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
        requestId,
        turnToken,
        turn,
        status: "ok",
      });
      trainingTurn?.finish({
        outcome,
        finishReason,
        stepCount: steps.length,
        stepCap: FRAME_GM_STEP_CAP,
        toolsUsed,
      });
      turnSpan.span.setAttributes({
        "chat.steps": steps.length,
        "chat.finish_reason": finishReason,
        "chat.tools_used": toolsUsed.join(",") || "(none)",
        "chat.turn_outcome": outcome,
        "frame.paused": awaiting.kind,
        "frame.ms_to_frame": Math.round(performance.now() - turnStartedAt),
      });
      endChatTurnSpan(turnSpan.span, "ok");
      // The last beat stands in for the frame: it is what the player answers.
      return { frame: beats[beats.length - 1], beats };
    }

    // Persist counter + the played frame ONLY on success — failed turns
    // must not burn turn numbers, and GET /frame must return this beat.
    // Each successful frame also appends to frameHistory (capped at
    // FRAME_HISTORY_CAP, oldest dropped) so the page can tab back
    // through prior turns. lastFrame stays the fast-path read.
    const fresh = await ctx.sessions.get(sessionId);

    // Still no art for this location: flip the slot to `pending` so the
    // frame is stored that way, and generate detached once it is. The
    // POST returns now; FRAME_IMAGE_READY or FRAME_IMAGE_UNAVAILABLE
    // settles the viewport when the outcome lands. With layout A the image
    // is the hero slot, so an unfilled one is a real gap rather than a
    // nicety.
    //
    // Keyed off the FRESH session, not the one loaded before the model
    // ran: outside combat the prompt tells the GM to call
    // `set_party_location` when the party moves, and the projection above
    // already read post-move state.
    // Using the stale id would generate and cache art for the location
    // the party just left, then hang it on this frame.
    // Scene art settles after the turn lease is released. Its own CAS update
    // must therefore use the ordinary context rather than this turn's fence.
    const sceneArt = await requestSceneArt({ ...unfencedCtx, sessionId }, frame, {
      sessionId,
      worldPackId: worldPackId ?? null,
      locationId:
        (fresh as { currentLocationId?: string } | null)?.currentLocationId ??
        (session as { currentLocationId?: string }).currentLocationId ??
        null,
    });

    // The frame is appended under compare-and-set. Minutes can pass
    // between reading the session and getting here — the model call and
    // every tool it made sit in between — so the snapshot this turn
    // started from is the last thing that should decide what gets
    // written. mutate() re-reads and re-appends if anything landed
    // meanwhile, which keeps a concurrent writer's beat in the history
    // instead of overwriting it.
    // Built after requestSceneArt so every beat carries the slot it settled
    // on (`pending` included — scene art resolves the turn's beats with it).
    frame.beatKind = "narration";
    const { beats } = FrameTurnBeatsSchema.parse({
      turn,
      beats: withPictureBeat(
        [...answeredBeats(), ...turnBeatsOf(frame, resolutions)],
        pictureBeat(frame)
      ),
    });

    commitSpan = turnSpan.runInContext(() =>
      startChildSpan("frame:commit", { "frame.phase": "OFFER" })
    );
    await writeWorld((currentWorld) => {
      const priorHistory = Array.isArray(currentWorld.frameHistory)
        ? (currentWorld.frameHistory as GameFrame[])
        : [];
      const frameHistory = [...priorHistory.filter((f) => f.id !== frame.id), frame].slice(
        -FRAME_HISTORY_CAP
      );
      const turnBeats = capTurnBeats(currentWorld.turnBeats, frameHistory, turn, beats);
      // A continued pause is over: the turn commits and clears it.
      const { pendingTurn: _continued, ...rest } = currentWorld;
      return {
        ...(continuation ? rest : currentWorld),
        frameTurn: turn,
        lastFrame: frame,
        frameHistory,
        turnBeats,
      };
    });
    endChildSpan(commitSpan, "ok");
    commitSpan = null;
    // Beats held for a RESIST offer that could still change are final now.
    publishRemainingBeats(resolutions);
    const msToFrame = performance.now() - turnStartedAt;

    // Only now that the frame is stored. The outcome is written onto the
    // stored copy, and with no usable provider it arrives in milliseconds
    // — started any earlier, it could land before the frame existed and
    // leave it stored `pending` with nothing left to settle it.
    sceneArt?.start();
    // Likewise the picture: its beat is stored now.
    settlePicture(beats);

    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      requestId,
      turnToken,
      turn,
      status: "ok",
    });

    // `finishReason` is NARRATE's (the turn's last port call); `outcome` keeps
    // RESOLVE's cap exhaustion ("capped") for downstream consumers.
    trainingTurn?.finish({
      outcome,
      finishReason,
      stepCount: steps.length,
      stepCap: FRAME_GM_STEP_CAP,
      toolsUsed,
    });
    turnSpan?.span.setAttributes({
      "chat.steps": steps.length,
      "chat.finish_reason": finishReason,
      "chat.tools_used": toolsUsed.join(",") || "(none)",
      "chat.turn_outcome": outcome,
      "frame.ms_to_frame": Math.round(msToFrame),
      ...(msToFirstNarration !== null
        ? { "frame.ms_to_first_narration": Math.round(msToFirstNarration) }
        : {}),
    });
    if (turnSpan) {
      // Only now that the frame is committed: an errored turn commits no
      // narration, so its trace keeps the input alone.
      setSpanIO(turnSpan.span, { output: frame.narration });
      setTraceIO(turnSpan.span, { output: frame.narration });
      endChatTurnSpan(turnSpan.span, "ok");
    }
    return { frame, beats };
  } catch (err) {
    // The turn stored no beat for the picture: its outcome has nowhere to go.
    (picture as TurnPicture | null)?.request.abandon();
    // Stop any pending delta flush, then close the stream marker so
    // subscribers don't wait on a turn that already failed (the POST
    // surfaces the actual error).
    stream.cancel();
    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      requestId,
      turnToken,
      turn,
      status: "error",
    });
    trainingTurn?.finish({ outcome: "error", finishReason: "error" });
    // Close any OFFER span the throw left open; at most one of the two
    // can be (commit only opens after projection closed).
    if (projectionSpan) endChildSpan(projectionSpan, err);
    if (commitSpan) endChildSpan(commitSpan, err);
    if (turnSpan) {
      // A failed turn can still have put words on screen — keep the
      // player-facing timing when it streamed.
      if (msToFirstNarration !== null) {
        turnSpan.span.setAttributes({
          "frame.ms_to_first_narration": Math.round(msToFirstNarration),
        });
      }
      endChatTurnSpan(turnSpan.span, err);
    }
    throw err;
  }
}

/**
 * The turn's results as NARRATE reads them on resume: the RESOLVE transcript
 * is gone, so each tool result is restated, in call order, as the GM's own
 * record of what it resolved.
 */
function resolvedRecord(results: readonly PendingTurn["toolResults"][number][]): string {
  const lines = results.map((r) => `- ${r.toolName}: ${JSON.stringify(r.output ?? null)}`);
  return ["[resolved this turn — tool results, in call order]", ...lines].join("\n");
}

/**
 * Resume a turn paused at DECIDE (#863 Phase 1, S3) and commit it.
 *
 * Runs NARRATE alone over the paused turn's tool results plus
 * `extraToolResults` (what the decision ran — a push or a resist), then
 * commits exactly as a turn that never paused does: the narration frame
 * appended to frameHistory, the turn's beats (the paused outcome beats, the
 * decision answered, then the narration beat) in turnBeats, frameTurn
 * advanced — and `pendingTurn` cleared in the same write. The write refuses
 * to land if the stored pendingTurn is no longer this one.
 *
 * Throws when the port cannot narrate on its own, when the session is gone,
 * and when NARRATE fails (nothing is committed; the turn stays paused).
 */
export async function resumePendingTurn(
  session: SessionState,
  pendingTurn: PendingTurn,
  extraToolResults: readonly PendingTurn["toolResults"][number][] = [],
  options: ResumePendingTurnOptions = {}
): Promise<FrameTurnResult> {
  const turnStartedAt = performance.now();
  const sessionId = session.metadata.id;
  const paused = PendingTurnSchema.parse(pendingTurn);
  // A STAKES pause holds its roll unexecuted (#577 S4): there is no outcome
  // to narrate until the held call runs, so only a DECIDE pause resumes here.
  if (paused.phase !== "decide") {
    throw new Error(
      `Turn ${paused.turn} is paused at ${paused.phase}; only a DECIDE pause narrates`
    );
  }
  const { turn } = paused;

  const turnPort = options.turnPort ?? defaultTurnPort();
  if (!turnPort.narrate) {
    throw new Error(`The ${turnPort.transport} turn port cannot resume a paused turn`);
  }
  const narratePort = turnPort.narrate.bind(turnPort);

  const unfencedCtx = createSqliteToolContext();
  const ctx = {
    ...createSqliteToolContext({ writeFence: options.writeFence }),
    sessionId,
    abortSignal: options.signal,
    loadedSkills: new Set<string>(),
  };
  const worldPackId = session.worldPackId ?? undefined;
  const rules = (await ctx.getRules(session)) as RulesContext;
  const fitd = getFitd(rules);

  const { stableSystem, perTurnSystem } = await frameSystemPrompt({
    sessionId,
    session,
    ctx,
    worldPackId,
    fitd,
    // A paused turn 1 reads the framing the unpaused turn 1 would have.
    framingContext: paused.opening?.framingContext ?? null,
  });

  const firstBeat = paused.beats[0];
  // A paused opening turn has no player line; it resumes on the opening prompt.
  const isOpening = isOpeningBeat(firstBeat);
  const playerInput = replayInputOf(firstBeat);
  // The turn began before the pause: what it revealed then rides on the
  // paused beats, and what was still hidden now may yet be revealed by the
  // resumed BOOKKEEP.
  const hiddenClocksBefore = hiddenClockIdsOf(session);
  for (const id of paused.beats.at(-1)?.revealedClockIds ?? []) hiddenClocksBefore.add(id);
  const results = [...paused.toolResults, ...extraToolResults];
  const messages = frameMemoryMessages((session.worldState ?? {}) as Record<string, unknown>);
  messages.push({ role: "user", content: playerInput });
  messages.push({ role: "assistant", content: resolvedRecord(results) });

  // ── Streaming plumbing (prose only: the beats already went out) ─────
  const turnToken = randomUUID();
  const requestId = options.requestId ?? turnToken;
  const stream = createFrameTurnStream({ sessionId, requestId, turnToken });
  const publishStreamEvent = stream.publish;

  publishStreamEvent<FrameTurnStartedPayload>(FrameStreamEventTypes.TURN_STARTED, {
    requestId,
    turnToken,
    turn,
  });

  let turnSpan: ReturnType<typeof startChatTurnSpan> | null = null;
  try {
    turnSpan = startChatTurnSpan(sessionId, {
      "chat.phase": "gameplay",
      "chat.transport": "frame",
      "frame.turn": turn,
      "frame.resumed": paused.awaiting.kind,
      ...(worldPackId ? { "chat.world_pack_id": worldPackId } : {}),
    });
    setSpanIO(turnSpan.span, { input: playerInput });
    setTraceIO(turnSpan.span, { input: playerInput });

    const { narration, finishReason } = await turnSpan.runInContext(() =>
      narratePort({
        system: { stable: stableSystem, perTurn: perTurnSystem },
        messages,
        toolContext: ctx,
        signal: options.signal,
        stream: { delta: stream.delta, flush: stream.flush },
        turn,
      })
    );

    // ── BOOKKEEP (after the resumed NARRATE) ─────────────────────────
    // Same contract as an unpaused turn: the prose is already out, its tools
    // go through the request ledger, and a failed or aborted BOOKKEEP commits
    // the turn with the results of the steps that ran plus the fallbacks.
    const bookkept: ToolResultLike[] = [];
    const bookkeepPort = turnPort.bookkeep?.bind(turnPort);
    if (bookkeepPort) {
      try {
        const { steps: bookkeepSteps, error } = await turnSpan.runInContext(() =>
          bookkeepPort({
            system: { stable: stableSystem, perTurn: perTurnSystem },
            messages,
            narration,
            tools: getToolDefinitionsForPhases(allSharedTools, ["exploration", "combat"], fitd),
            bookkeep: {
              toolNames: BOOKKEEPING_TOOLS,
              prompt: buildBookkeepPrompt({ positionEffect: fitd.positionEffect }),
            },
            toolContext: ctx,
            ...(options.executeTool ? { executeTool: options.executeTool } : {}),
            signal: options.signal,
            turn,
          })
        );
        bookkept.push(...resultsOf(bookkeepSteps));
        if (error !== undefined) logBookkeepFailure(sessionId, options.signal, error);
      } catch (err) {
        logBookkeepFailure(sessionId, options.signal, err);
      }
    }
    const frameResults = [...results, ...bookkept];

    // The narration beat, projected from the state the decision left.
    const frame = await projectGameFrame(sessionId, { turn });
    if (!frame) throw new Error(`Session disappeared during turn: ${sessionId}`);
    // Same frame id the paused beats were cut from, so `${id}-b${n}` holds.
    // A DECIDE pause a STAKES continuation wrote leads with its stakes beat,
    // and one whose only roll paused leads with its picture, if it took one.
    frame.id = firstBeat.id.replace(/-(?:b\d+|stakes|picture)$/, "");
    frame.revealedClockIds = revealedClockIdsOf(frame, hiddenClocksBefore, frameResults);
    frame.leadsRevealed = leadsRevealedOf(frameResults);
    applySceneBands(frame, frameResults);
    const lastResolution = paused.beats.at(-1)?.resolution;
    if (lastResolution) frame.resolution = lastResolution;
    frame.narration = narration || "The moment passes in silence.";
    if (!isOpening) {
      frame.playerInput = playerInput;
      const playerCharacterId = firstBeat.playerCharacterId ?? humanPlayerCharacterIdOf(session);
      if (playerCharacterId !== undefined) frame.playerCharacterId = playerCharacterId;
    }
    if (firstBeat.actNumber !== undefined) frame.actNumber = firstBeat.actNumber;
    applyActions(frame, frameResults, fitd);
    // Turn-1 opening art, as an unpaused turn 1 hangs it (runFrameTurn).
    const openingImageUrl = paused.opening?.imageUrl;
    if (openingImageUrl && frame.image.status !== "ready") {
      frame.image = { url: openingImageUrl, status: "ready" };
    }

    const fresh = await ctx.sessions.get(sessionId);
    const sceneArt = await requestSceneArt({ ...unfencedCtx, sessionId }, frame, {
      sessionId,
      worldPackId: worldPackId ?? null,
      locationId:
        (fresh as { currentLocationId?: string } | null)?.currentLocationId ??
        (session as { currentLocationId?: string }).currentLocationId ??
        null,
    });

    frame.beatKind = "narration";
    // The decision is answered: the committed beats wait on nothing, and
    // share the narration beat's scene slot so scene art settles them all.
    const outcomes = paused.beats.map(
      ({ awaiting: _answered, ...beat }): GameFrame => ({
        ...beat,
        image: { ...frame.image },
      })
    );
    let { beats } = FrameTurnBeatsSchema.parse({ turn, beats: [...outcomes, frame] });

    await ctx.sessions.mutate(sessionId, (current) => {
      const currentWorld = current.worldState ?? {};
      if (currentWorld.pendingTurn?.requestId !== paused.requestId) {
        throw new Error(`Turn ${turn} is no longer paused on request ${paused.requestId}`);
      }
      // A picture can settle into the stored pendingTurn while this resume
      // narrates (its outcome is announced then): commit the stored picture,
      // not the copy `paused` was read with, or the announced art is lost.
      const storedPictures = new Map(
        currentWorld.pendingTurn.beats.flatMap((b) => (b.picture ? [[b.id, b.picture]] : []))
      );
      beats = beats.map((beat) => {
        const stored = beat.picture ? storedPictures.get(beat.id) : undefined;
        return stored ? { ...beat, picture: { ...stored, image: { ...stored.image } } } : beat;
      });
      const priorHistory = Array.isArray(currentWorld.frameHistory)
        ? (currentWorld.frameHistory as GameFrame[])
        : [];
      const frameHistory = [...priorHistory.filter((f) => f.id !== frame.id), frame].slice(
        -FRAME_HISTORY_CAP
      );
      const turnBeats = capTurnBeats(currentWorld.turnBeats, frameHistory, turn, beats);
      const { pendingTurn: _resumed, ...rest } = currentWorld;
      current.worldState = {
        ...rest,
        frameTurn: turn,
        lastFrame: frame,
        frameHistory,
        turnBeats,
      };
    });

    sceneArt?.start();
    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      requestId,
      turnToken,
      turn,
      status: "ok",
    });
    turnSpan.span.setAttributes({
      "chat.finish_reason": finishReason,
      "frame.ms_to_frame": Math.round(performance.now() - turnStartedAt),
    });
    setSpanIO(turnSpan.span, { output: frame.narration });
    setTraceIO(turnSpan.span, { output: frame.narration });
    endChatTurnSpan(turnSpan.span, "ok");
    return { frame, beats };
  } catch (err) {
    stream.cancel();
    publishStreamEvent<FrameTurnFinishedPayload>(FrameStreamEventTypes.TURN_FINISHED, {
      requestId,
      turnToken,
      turn,
      status: "error",
    });
    if (turnSpan) endChatTurnSpan(turnSpan.span, err);
    throw err;
  }
}

/**
 * Continue a turn paused at STAKES (#577 S4) once the player pressed Roll
 * and the held roll ran (`rollResult`, what it returned).
 *
 * resumePendingTurn narrates only, which is right after a DECIDE answer but
 * would skip the roll's consequences here: the roll ran outside RESOLVE, so
 * the damage, clocks and conditions it calls for were never applied. This
 * runs one more RESOLVE over the turn's frame history, the player's input
 * and the record of what ran (the paused results, then the roll), told to
 * apply the roll's consequences without rolling again. Nothing is held on
 * this run; a DECIDE pause still applies, so a failed roll can offer a push
 * or resist — saved as a phase "decide" pendingTurn under this request's
 * id. Otherwise NARRATE, BOOKKEEP and the commit run as in runFrameTurn:
 * the answered stakes beat, the outcome beats (the roll's first), then the
 * narration, under the paused turn's number, with pendingTurn cleared in the
 * same write. Either write refuses to land if the stored pendingTurn is no
 * longer this one.
 */
export async function continuePendingTurn(
  session: SessionState,
  pendingTurn: PendingTurn,
  rollResult: PendingTurnToolResult,
  options: ContinuePendingTurnOptions = {}
): Promise<FrameTurnResult> {
  const paused = PendingTurnSchema.parse(pendingTurn);
  if (paused.phase !== "stakes") {
    throw new Error(
      `Turn ${paused.turn} is paused at ${paused.phase}; only a STAKES pause continues`
    );
  }
  const roll = PendingTurnToolResultSchema.parse(rollResult);
  if (roll.toolName !== paused.held.toolName) {
    throw new Error(`Turn ${paused.turn} held ${paused.held.toolName}, not ${roll.toolName}`);
  }
  const stakesBeat = paused.beats[0];
  // A paused opening turn continues as the opening turn: no player line.
  const input: FrameTurnInput = isOpeningBeat(stakesBeat)
    ? { opening: true }
    : { text: stakesBeat.playerInput ?? paused.awaiting.attempt };
  return executeFrameTurn(
    session.metadata.id,
    input,
    {
      ...options,
      pauseForDecisions: options.pauseForDecisions ?? true,
    },
    { pending: paused, rollResult: roll, stakesBeat }
  );
}
