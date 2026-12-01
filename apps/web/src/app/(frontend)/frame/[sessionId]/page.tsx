"use client";

/**
 * Frame-loop play page: the game's only play surface.
 *
 * GET /api/sessions/:id/frame on load (HUD frame), then each player
 * action POSTs /frame/turn and swaps in the returned frame whole.
 * While a turn resolves, the executor streams narration over the
 * existing /ws/game/:id event bus (session chat channel). A step's text
 * is only released once that step is known to be prose rather than the
 * GM's working-out, so the beat arrives close to the end of the turn;
 * until then the panel shows the thinking indicator. The beat types in
 * from the first streamed character and carries straight on into the
 * returned frame (TurnLog's useProgressiveReveal), with no snap and
 * no retype. Scene bands (dialogue, shop, rest, combat targets) appear
 * once the reveal finishes — read, then choose — and a click on the
 * narration skips ahead. Dialogue responses and rest options submit
 * immediately — choosing IS the action. Combat targets ride along with
 * the parser text.
 *
 * Turn history: GET /frame/history on load hydrates prior turns, and
 * FrameSurface's turn log is the history (#1291 M1.4): it gets every held
 * turn, oldest first, ending on the live frame, and the surface always
 * shows the live turn. There is no turn paging — no ◀/▶, no arrow keys,
 * no "viewing a past turn" strip. Every player submit (parser, dialogue
 * response, rest option) bumps `submitSignal`, re-pinning the log to its
 * bottom.
 *
 * Beats (#863 Phase 1): a turn answers with every beat it committed —
 * outcome cards, then narration — and the page stacks them in the
 * turn log (FrameSurface → TurnLog). A turn that ends on a push or
 * resist offer pauses there: its last beat carries `awaiting`, and the
 * log draws the DecisionPanel as that turn's last row (the input stays,
 * disabled) until the player answers there (#1291 M2.1b). The
 * answer POSTs /frame/turn/decision, whose narration streams in under the
 * outcome beats and whose returned beats replace the paused ones. A
 * reload lands back on the decision (GET /frame `pending`); the log shows
 * each past turn's beats (GET /frame/history `beats`).
 *
 * Scene art: a frame whose art is still generating ships `pending`
 * (the CONJURING pulse). FRAME_IMAGE_READY swaps the art in and
 * FRAME_IMAGE_UNAVAILABLE resolves the slot to `none` (the scene band
 * keeps its space and shows the placeholder), patched by frame id
 * wherever the frame is held.
 */

import { SCENE_ART_PENDING_TIMEOUT_MS } from "@/lib/frame-art";
import React from "react";
import { useParams } from "next/navigation";
import { z } from "zod";
import {
  FrameAwaitingSchema,
  FrameTurnBeatsSchema,
  GameFrameSchema,
  type FrameAwaiting,
  type GameFrame,
} from "@mythxengine/types";
import { FrameSurface } from "@/components/frame";
import type { BeatDecisionChoice, ParserSubmission } from "@/components/frame";
import { EventBusProvider, useEventBusContext, useEventListener } from "@/contexts/EventBusContext";
import type { BusEvent } from "@/server/eventBus/types";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  isFrameNarrationDeltaPayload,
  isFrameImageReadyPayload,
  isFrameImageUnavailablePayload,
  isFrameTurnStartedPayload,
  isFrameTurnQueuedPayload,
  isFrameTurnFinishedPayload,
} from "@/server/frames/stream-events";
import { useRafText } from "./useRafText";

export default function FramePlayPage() {
  const { sessionId } = useParams<{ sessionId: string }>();

  if (!sessionId) return null;

  return (
    <EventBusProvider key={sessionId} sessionId={sessionId}>
      <FramePlayView sessionId={sessionId} />
    </EventBusProvider>
  );
}

function mergeFrames(older: GameFrame[], newer: GameFrame[]): GameFrame[] {
  return [...new Map([...older, ...newer].map((f) => [f.id, f])).values()]
    .sort((a, b) => a.turn - b.turn)
    .slice(-100);
}

/**
 * Settle a frame's image slot with the scene-art outcome received for it,
 * if any. Art always lands: a reload reads a still-generating frame back
 * as `none`, and the art is still worth showing when it arrives. `none`
 * only settles a slot that is waiting — it must never blank art.
 */
function settleArt(frame: GameFrame, outcomes: ReadonlyMap<string, GameFrame["image"]>): GameFrame {
  if (frame.picture) return settlePictureBeat(frame, frame.picture, outcomes);
  const image = outcomes.get(frame.id);
  if (!image) return frame;
  if (image.status === "none" && frame.image.status !== "pending") return frame;
  return { ...frame, image };
}

/**
 * The id an image beat's scene slot settles under (#1291): the beat's own id
 * addresses its picture, and the scene it shares with the turn settles with
 * the narration beat it was cut from.
 */
function pictureSceneIdOf(beatId: string): string {
  return beatId.replace(/-picture$/, "");
}

/** One slot with its outcome, if any: `none` only settles a waiting slot. */
function settleSlot(
  slot: GameFrame["image"],
  outcome: GameFrame["image"] | undefined
): GameFrame["image"] {
  if (!outcome || (outcome.status === "none" && slot.status !== "pending")) return slot;
  return outcome;
}

/** An image beat: its picture under its own id, its scene under the turn's. */
function settlePictureBeat(
  frame: GameFrame,
  picture: NonNullable<GameFrame["picture"]>,
  outcomes: ReadonlyMap<string, GameFrame["image"]>
): GameFrame {
  const image = settleSlot(frame.image, outcomes.get(pictureSceneIdOf(frame.id)));
  const pictureImage = settleSlot(picture.image, outcomes.get(frame.id));
  if (image === frame.image && pictureImage === picture.image) return frame;
  return { ...frame, image, picture: { ...picture, image: pictureImage } };
}

/** Settle art across every turn's beats (only `frameId`'s, when given). */
function settleBeatsArt(
  all: Record<number, GameFrame[]>,
  outcomes: ReadonlyMap<string, GameFrame["image"]>,
  frameId?: string
): Record<number, GameFrame[]> {
  let changed = false;
  const next: Record<number, GameFrame[]> = {};
  for (const [turn, beats] of Object.entries(all)) {
    next[Number(turn)] = beats.map((b) => {
      if (
        frameId !== undefined &&
        b.id !== frameId &&
        !(b.picture && pictureSceneIdOf(b.id) === frameId)
      )
        return b;
      const settled = settleArt(b, outcomes);
      if (settled !== b) changed = true;
      return settled;
    });
  }
  return changed ? next : all;
}

/** The scene-art outcome an image event carries; null for any other event. */
function artOutcomeOf(event: BusEvent): { frameId: string; image: GameFrame["image"] } | null {
  if (event.type === FrameStreamEventTypes.IMAGE_READY && isFrameImageReadyPayload(event.payload)) {
    const { frameId, url, caption } = event.payload;
    return { frameId, image: { url, status: "ready", ...(caption ? { caption } : {}) } };
  }
  if (
    event.type === FrameStreamEventTypes.IMAGE_UNAVAILABLE &&
    isFrameImageUnavailablePayload(event.payload)
  ) {
    // Terminal: no art is coming. The slot resolves to `none` and the
    // scene band keeps its space and shows the placeholder, rather than
    // pulsing CONJURING for art that will never land.
    return { frameId: event.payload.frameId, image: { url: null, status: "none" } };
  }
  return null;
}

/** GET /frame's paused-turn decision (#863 Phase 1, S3c). */
const PendingDecisionSchema = z
  .object({
    requestId: z.string(),
    awaiting: FrameAwaitingSchema,
    beats: z.array(GameFrameSchema).min(1),
  })
  .strict();

/** GET /frame/history's beats map: turn number (as a JSON key) → that turn's beats. */
const HistoryBeatsSchema = z.record(z.string(), z.array(GameFrameSchema).min(1));

/** The decisions the page answers. Bargains are not emitted yet. */
type AnswerableAwaiting = Extract<FrameAwaiting, { kind: "push" | "resist" | "stakes_confirm" }>;
/** Push/resist commit, accept declines either; roll/rethink answer a stakes pause. */
type DecisionChoice = "push" | "resist" | "accept" | "roll" | "rethink";

/**
 * When a turn pauses for "Roll or Rethink?" before a roll (#577 S4): only
 * for desperate rolls, by default. A suggested action that shows its stakes
 * never pauses — the click is the confirm. The turn route reads it per
 * request; it is not part of the frame.
 */
type StakesConfirmPolicy = "always" | "desperate" | "off";
const STAKES_CONFIRM: StakesConfirmPolicy = "desperate";

/** Whether a turn answered paused on the stakes confirm, before any roll. */
function pausedOnStakes(frame: GameFrame | null | undefined): boolean {
  return frame?.awaiting?.kind === "stakes_confirm";
}

function answerableAwaiting(frame: GameFrame | null | undefined): AnswerableAwaiting | null {
  const awaiting = frame?.awaiting;
  return awaiting &&
    (awaiting.kind === "push" || awaiting.kind === "resist" || awaiting.kind === "stakes_confirm")
    ? awaiting
    : null;
}

/** Parse a turn's `beats` against the frame it ends on; null when they don't hold. */
function parseTurnBeats(frame: GameFrame, beats: unknown): GameFrame[] | null {
  const parsed = FrameTurnBeatsSchema.safeParse({ turn: frame.turn, beats });
  return parsed.success ? parsed.data.beats : null;
}

/**
 * The beats FrameSurface should stack for `frame`, or undefined to render
 * the frame alone. Beats only belong to the frame they end on; a lone
 * narration beat IS the frame, and rendering it alone keeps its prose
 * typing in.
 */
function reelBeatsFor(
  frame: GameFrame,
  beats: readonly GameFrame[] | undefined
): GameFrame[] | undefined {
  if (!beats || beats.length === 0 || beats[beats.length - 1].id !== frame.id) return undefined;
  const [only] = beats;
  if (beats.length === 1 && !only.awaiting && (only.beatKind ?? "narration") === "narration") {
    return undefined;
  }
  return [...beats];
}

/**
 * The turn log's frames, oldest first, up to and including `live`'s turn:
 * one entry per turn — the turn's beats when they end on its frame, else
 * the frame alone. The live frame stands for its turn, so a paused turn
 * (not in history yet) shows its beats and a rethink's projection replaces
 * the turn it reloaded.
 */
function logFramesFor(
  history: readonly GameFrame[],
  live: GameFrame,
  beatsByTurn: Readonly<Record<number, GameFrame[]>>
): GameFrame[] {
  const byTurn = new Map<number, GameFrame>();
  for (const f of history) if (f.turn < live.turn) byTurn.set(f.turn, f);
  byTurn.set(live.turn, live);
  return [...byTurn.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([turn, f]) => {
      const beats = beatsByTurn[turn];
      return beats && beats.length > 0 && beats[beats.length - 1].id === f.id ? beats : [f];
    });
}

/** Keep the beats of the newest 101 turns (history's 100 plus the live one). */
function withTurnBeats(
  current: Record<number, GameFrame[]>,
  entries: Array<[number, GameFrame[]]>
): Record<number, GameFrame[]> {
  const next = { ...current };
  for (const [turn, beats] of entries) next[turn] = beats;
  const turns = Object.keys(next)
    .map(Number)
    .sort((a, b) => a - b);
  for (const turn of turns.slice(0, Math.max(0, turns.length - 101))) delete next[turn];
  return next;
}

type PendingTurn = {
  requestId: string;
  text: string;
  draft: string;
  expectedTurn: number;
  /**
   * The server-driven opening turn: it carries no player text (`text` is
   * empty), so it never shows a player line.
   */
  opening: boolean;
  /** The clicked suggestion's id; absent for free text and the opening turn. */
  actionId?: string;
};

type RequestStatus = {
  requestId: string;
  status: "queued" | "active" | "completed" | "failed" | "cancelled" | "recovery_required";
  outcome: "committed" | "in_progress" | "failed" | "unknown" | "reconciled";
  expectedTurn: number;
  effectsMayHaveCommitted: boolean;
  queuePosition?: number;
  frame?: GameFrame;
};

/**
 * A turn that has not landed. `in_progress` is polled quietly under the
 * thinking indicator; `failed` (nothing committed) and `unknown` (the outcome
 * could not be confirmed) end the chat log on the "The GM lost the thread.
 * Try again" line. There is no banner: recovery is not a player concept.
 */
type RecoveryNotice = { kind: "in_progress" | "failed" | "unknown" };

/** What Try again re-sends once any recovery hold is cleared. */
type RetryIntent =
  | { opening: true }
  | { opening: false; text: string; draft: string; actionId?: string };

type SessionRecoveryHold = {
  recoveryId: string;
  operationType: "turn" | "push";
  effectsMayHaveCommitted: boolean;
};

/** submitTurn's intent for the server-driven opening turn (no player text). */
const OPENING_TURN = { opening: true } as const;

/**
 * The projection of a session whose opening turn has not committed: turn 0,
 * no narration. It names no committed frame, so a recovery review of it
 * sends `frameId: null`.
 */
function isOpeningFrame(frame: GameFrame): boolean {
  return frame.turn === 0 && frame.narration === "";
}

const pendingKey = (sessionId: string) => `mythxengine:frame-pending:${sessionId}`;
const draftKey = (sessionId: string) => `mythxengine:frame-draft:${sessionId}`;

function readPendingTurn(sessionId: string): PendingTurn | null {
  try {
    const value = JSON.parse(
      window.sessionStorage.getItem(pendingKey(sessionId)) ?? "null"
    ) as unknown;
    if (
      !value ||
      typeof value !== "object" ||
      typeof (value as PendingTurn).requestId !== "string" ||
      typeof (value as PendingTurn).text !== "string" ||
      typeof (value as PendingTurn).draft !== "string" ||
      typeof (value as PendingTurn).expectedTurn !== "number" ||
      typeof (value as PendingTurn).opening !== "boolean" ||
      ((value as PendingTurn).actionId !== undefined &&
        typeof (value as PendingTurn).actionId !== "string")
    )
      return null;
    return value as PendingTurn;
  } catch {
    return null;
  }
}

function parseRequestStatus(value: unknown): RequestStatus | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as RequestStatus;
  if (
    typeof candidate.requestId !== "string" ||
    !["queued", "active", "completed", "failed", "cancelled", "recovery_required"].includes(
      candidate.status
    ) ||
    !["committed", "in_progress", "failed", "unknown", "reconciled"].includes(candidate.outcome) ||
    typeof candidate.expectedTurn !== "number" ||
    typeof candidate.effectsMayHaveCommitted !== "boolean" ||
    ((candidate.queuePosition !== undefined || candidate.status === "queued") &&
      (typeof candidate.queuePosition !== "number" || candidate.queuePosition < 1))
  )
    return null;
  if (candidate.frame !== undefined) {
    const parsed = GameFrameSchema.safeParse(candidate.frame);
    if (!parsed.success) return null;
    candidate.frame = parsed.data;
  }
  return candidate;
}

function parseSessionRecovery(value: unknown): SessionRecoveryHold | null | undefined {
  if (!value || typeof value !== "object") return undefined;
  const candidate = value as Record<string, unknown>;
  if (candidate.recoveryRequired === false) return null;
  if (
    candidate.recoveryRequired !== true ||
    typeof candidate.recoveryId !== "string" ||
    (candidate.operationType !== "turn" && candidate.operationType !== "push") ||
    typeof candidate.effectsMayHaveCommitted !== "boolean"
  )
    return undefined;
  return {
    recoveryId: candidate.recoveryId,
    operationType: candidate.operationType,
    effectsMayHaveCommitted: candidate.effectsMayHaveCommitted,
  };
}

function responseCode(body: unknown): string {
  return body && typeof body === "object" && typeof (body as { code?: unknown }).code === "string"
    ? (body as { code: string }).code
    : "";
}

function responseMessage(status: number, body: unknown): string {
  const code = responseCode(body);
  if (code === "FRAME_STALE") return "THE GAME ADVANCED ELSEWHERE — CURRENT STATE RESTORED";
  if (code === "FRAME_BUSY") return "ANOTHER FRAME CHANGE IS STILL IN PROGRESS";
  // GET /frame and /history answer 401 before they look the session up, so a
  // missing or foreign session surfaces here (after the identity re-claim).
  if (status === 401) return "THIS RUN BELONGS TO ANOTHER PLAYER OR NO LONGER EXISTS";
  if (status === 404) return "THIS RUN IS NO LONGER AVAILABLE";
  if (status === 503) return "THE GM SERVICE IS UNAVAILABLE — CHECK SETTINGS AND TRY AGAIN";
  return "THE TURN COULD NOT BE COMPLETED";
}

/** A failed read of the current state, carrying the HTTP status (0: no response). */
class FrameReadError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** A re-read of the current state failed: what the Try again line says. */
type RefreshFailure = { message: string; home: boolean };

/**
 * The failed re-read in plain player wording. A game that is gone or another
 * player's (401, 404) cannot be retried: the line links home instead.
 */
function refreshFailure(cause: unknown): RefreshFailure {
  const status = cause instanceof FrameReadError ? cause.status : 0;
  if (status === 401)
    return { message: "This game belongs to another player, or it no longer exists.", home: true };
  if (status === 404) return { message: "This game is no longer available.", home: true };
  if (status === 503)
    return { message: "The GM can't be reached right now — check Settings.", home: false };
  return { message: "The game couldn't be loaded just now.", home: false };
}

/** Why the identity claim (POST /token) failed, when it wasn't an ownership refusal. */
function claimFailureMessage(status: number): string {
  // The token route answers 404 for a missing session and for one still in
  // setup (no human host to claim yet).
  if (status === 404) return "THIS RUN HAS NO PLAYER YET OR NO LONGER EXISTS";
  // A 5xx or a failed request is transient: the load can be retried.
  return "THE RUN COULD NOT BE LOADED — TRY AGAIN";
}

function decisionErrorMessage(status: number, body: unknown): string {
  if (status === 503) return "THE GM SERVICE IS UNAVAILABLE — CHECK SETTINGS AND TRY AGAIN";
  if (responseCode(body) === "FRAME_BUSY") return "ANOTHER FRAME CHANGE IS STILL IN PROGRESS";
  if (
    responseCode(body) === "FRAME_DECISION_REFUSED" &&
    body &&
    typeof body === "object" &&
    typeof (body as { error?: unknown }).error === "string"
  ) {
    return (body as { error: string }).error;
  }
  return "THE DECISION COULD NOT BE COMPLETED — TRY AGAIN";
}

function FramePlayView({ sessionId }: { sessionId: string }) {
  const { connectionState, reconnect } = useEventBusContext();
  const [frame, setFrame] = React.useState<GameFrame | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [historyError, setHistoryError] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [queuePosition, setQueuePosition] = React.useState<number | null>(null);
  // A failed re-read of the current state: the Try again line names it.
  const [error, setError] = React.useState<RefreshFailure | null>(null);
  const [targetEnemyId, setTargetEnemyId] = React.useState<string | null>(null);
  const [choiceId, setChoiceId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const [recovery, setRecovery] = React.useState<RecoveryNotice | null>(null);
  const [recoveryHold, setRecoveryHold] = React.useState<SessionRecoveryHold | null>(null);
  const [recoveryChecked, setRecoveryChecked] = React.useState(false);
  // Try again is running: its line is disabled and input stays locked.
  const [retrying, setRetrying] = React.useState(false);
  // The turn Try again re-sends once nothing blocks a new turn.
  const [queuedRetry, setQueuedRetry] = React.useState<RetryIntent | null>(null);

  // Turn history: played frames oldest→newest (server-capped at 100).
  const [history, setHistory] = React.useState<GameFrame[]>([]);
  // Bumped on every player submit: the turn log re-pins to the bottom.
  const [submitSignal, setSubmitSignal] = React.useState(0);
  // Each turn's beats by turn number: the live turn's from its POST (or the
  // paused turn's from GET /frame), past turns' from GET /frame/history.
  const [beatsByTurn, setBeatsByTurn] = React.useState<Record<number, GameFrame[]>>({});
  // The player's answer per decisionId, so a settled decision collapses
  // truthfully in the turn log's decision lines (#1291 M2).
  const [decisionChoices, setDecisionChoices] = React.useState<Record<string, BeatDecisionChoice>>(
    {}
  );
  const [decisionBusy, setDecisionBusy] = React.useState(false);
  const [decisionError, setDecisionError] = React.useState<string | null>(null);
  // Roll on a stakes pause closes the panel at once: the stakes line stays in
  // the reel and the turn plays on under the thinking indicator.
  const [rollingStakes, setRollingStakes] = React.useState(false);
  // Rethink hands the draft back to the input with focus; cleared on the next turn.
  const [focusDraft, setFocusDraft] = React.useState(false);

  // Live narration streamed from the in-flight turn. Deltas accumulate in
  // `useRafText`'s ref and `streamingText` commits at most once per
  // animation frame (#1291 S5); the stream's end flushes it so the final
  // text is never lost. `instantNarration` shows a frame's
  // prose at once: used on load and refresh — never for a freshly played
  // turn, whose beat always types in.
  const {
    text: streamingText,
    append: appendStreamingText,
    flush: flushStreamingText,
    reset: resetStreamingText,
  } = useRafText();
  const [instantNarration, setInstantNarration] = React.useState(false);
  // Echo of the submitted action, shown dim in the terminal panel until
  // the next frame swaps in (or the turn errors).
  const [pendingPlayerLine, setPendingPlayerLine] = React.useState<string | null>(null);
  const turnTokenRef = React.useRef<string | null>(null);
  const busyRef = React.useRef(false);
  const lifetimeRef = React.useRef<AbortController | null>(null);
  const refreshRef = React.useRef<AbortController | null>(null);
  const statusTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const statusRequestRef = React.useRef<AbortController | null>(null);
  const recoveryRequestRef = React.useRef<AbortController | null>(null);
  const pendingTurnRef = React.useRef<PendingTurn | null>(null);
  const recoveryHoldRef = React.useRef<SessionRecoveryHold | null>(null);
  // The last authoritative read: the frame and the revision token a recovery
  // review names. A ref, so Try again reads it fresh after its own refresh.
  const reviewRef = React.useRef<{ frame: GameFrame; token: string } | null>(null);
  // A turn that ended failed after its pending record was dropped (a confirmed
  // failure, or a turn refused for a recovery hold): Try again re-sends it.
  const failedTurnRef = React.useRef<PendingTurn | null>(null);
  const retryingRef = React.useRef(false);
  const inspectPendingRef = React.useRef<
    (pending: PendingTurn) => Promise<RequestStatus["outcome"] | null>
  >(async () => null);
  const connectedOnceRef = React.useRef(false);
  const connectionLostRef = React.useRef(false);
  const draftRef = React.useRef("");
  // Shared synchronous admission: React state alone cannot exclude two events
  // dispatched before a render, or a turn racing an outcome push.
  const requestRef = React.useRef<AbortController | null>(null);
  const requestIdRef = React.useRef<string | null>(null);
  // An open push/resist decision on the live frame: no new turn until it is answered.
  const decisionOpenRef = React.useRef(false);
  // Scene-art outcomes by frame id. An outcome can reach the page before
  // the frame it belongs to: generation starts once the frame is stored,
  // and with no usable image provider it settles in milliseconds — often
  // ahead of the POST response carrying that frame. Every frame the page
  // takes in passes through `settleArt`, so an early outcome still lands.
  const artOutcomesRef = React.useRef(new Map<string, GameFrame["image"]>());
  const artDeadlinesRef = React.useRef(new Map<string, number>());

  // Storage failures or a missed WebSocket event must not pulse forever.
  // Retain each frame's original deadline across pushes and history updates.
  React.useEffect(() => {
    const deadlines = artDeadlinesRef.current;
    // Every frame id still waiting on art, wherever it is held — the live
    // frame, history, or a turn's beats (keyed by the same id
    // `settleBeatsArt` looks up in `artOutcomesRef`).
    const pending = new Set<string>();
    const collect = (f: GameFrame) => {
      if (!f.picture) {
        if (f.image.status === "pending") pending.add(f.id);
        return;
      }
      // An image beat waits under two ids: its picture's and its scene's.
      if (f.picture.image.status === "pending") pending.add(f.id);
      if (f.image.status === "pending") pending.add(pictureSceneIdOf(f.id));
    };
    history.forEach(collect);
    if (frame) collect(frame);
    for (const beats of Object.values(beatsByTurn)) beats.forEach(collect);
    for (const id of deadlines.keys()) {
      if (!pending.has(id)) deadlines.delete(id);
    }
    for (const id of pending) {
      if (!deadlines.has(id)) deadlines.set(id, Date.now() + SCENE_ART_PENDING_TIMEOUT_MS);
    }
    if (!deadlines.size) return;
    const timer = setTimeout(
      () => {
        const outcomes = artOutcomesRef.current;
        for (const [id, deadline] of deadlines) {
          if (deadline <= Date.now()) {
            if (outcomes.get(id)?.status !== "ready")
              outcomes.set(id, { url: null, status: "none" });
            deadlines.delete(id);
          }
        }
        setFrame((f) => (f ? settleArt(f, outcomes) : f));
        setHistory((frames) => frames.map((f) => settleArt(f, outcomes)));
        setBeatsByTurn((all) => settleBeatsArt(all, outcomes));
      },
      Math.max(0, Math.min(...deadlines.values()) - Date.now())
    );
    return () => clearTimeout(timer);
  }, [frame, history, beatsByTurn]);

  const persistPendingTurn = React.useCallback(
    (next: PendingTurn | null) => {
      if (pendingTurnRef.current?.requestId !== next?.requestId) {
        statusRequestRef.current?.abort();
        statusRequestRef.current = null;
        if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }
      pendingTurnRef.current = next;
      try {
        if (next) window.sessionStorage.setItem(pendingKey(sessionId), JSON.stringify(next));
        else window.sessionStorage.removeItem(pendingKey(sessionId));
      } catch {
        // Recovery remains available for this page lifetime when storage is unavailable.
      }
    },
    [sessionId]
  );

  const updateDraft = React.useCallback(
    (next: string) => {
      draftRef.current = next;
      setDraft(next);
      try {
        if (next) window.sessionStorage.setItem(draftKey(sessionId), next);
        else window.sessionStorage.removeItem(draftKey(sessionId));
      } catch {
        // A private browsing/storage failure must not break the action input.
      }
    },
    [sessionId]
  );

  const resetStream = React.useCallback(() => {
    turnTokenRef.current = null;
    resetStreamingText();
    setQueuePosition(null);
  }, [resetStreamingText]);

  const refreshAuthoritative = React.useCallback(
    async (reason: "initial" | "recovery" | "history" = "recovery"): Promise<boolean> => {
      refreshRef.current?.abort();
      const refresh = new AbortController();
      refreshRef.current = refresh;
      if (reason === "initial") {
        setLoading(true);
        setLoadError(null);
      }

      // GET /frame and GET /frame/history need this session's identity
      // cookie. A session opened on this device without one (another
      // browser, a cleared cookie, the cookie held for a different session)
      // claims the host seat once per refresh — the same claim the lobby
      // makes — shared by both reads, which then read again.
      // The claim resolves to the token route's status (0 when the request
      // itself failed), so a refused claim and a transient one read apart.
      let claim: Promise<number> | null = null;
      const claimIdentity = (): Promise<number> => {
        claim ??= fetch(`/api/sessions/${sessionId}/token`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "",
          signal: refresh.signal,
        }).then(
          (response) => response.status,
          () => 0
        );
        return claim;
      };
      const readAsSession = async (read: () => Promise<Response>): Promise<Response> => {
        const response = await read();
        if (response.status !== 401) return response;
        const claimStatus = await claimIdentity();
        // Claimed: a re-read that still answers 401 names the foreign run.
        if (claimStatus >= 200 && claimStatus < 300) return read();
        // Refused for ownership: the original 401 names the foreign run.
        if (claimStatus === 401 || claimStatus === 403) return response;
        throw new FrameReadError(claimFailureMessage(claimStatus), claimStatus);
      };

      type LiveRead = { frame: GameFrame; reviewToken: string; beats?: GameFrame[] };
      const getFrame = async (): Promise<LiveRead> => {
        const response = await readAsSession(() =>
          fetch(`/api/sessions/${sessionId}/frame`, {
            signal: refresh.signal,
            cache: "no-store",
          })
        );
        const body = (await response.json().catch(() => null)) as unknown;
        if (!response.ok)
          throw new FrameReadError(responseMessage(response.status, body), response.status);
        const candidate =
          body && typeof body === "object"
            ? (body as { frame?: unknown; reviewToken?: unknown; pending?: unknown })
            : {};
        const parsed = GameFrameSchema.safeParse(candidate.frame);
        if (
          !parsed.success ||
          typeof candidate.reviewToken !== "string" ||
          candidate.reviewToken.length === 0
        )
          throw new Error("THE SAVED FRAME COULD NOT BE READ");
        if (candidate.pending === undefined) {
          return { frame: parsed.data, reviewToken: candidate.reviewToken };
        }
        // A turn paused at DECIDE: its last beat is what the player answers,
        // so it stands in for the live frame (as the paused POST's did).
        const pending = PendingDecisionSchema.safeParse(candidate.pending);
        if (!pending.success) throw new Error("THE SAVED FRAME COULD NOT BE READ");
        // `pending.awaiting` is the decision the server waits on; the last
        // beat carries it too, and the panel reads it from there.
        const { awaiting, beats: pausedBeats } = pending.data;
        const awaitingBeat: GameFrame = { ...pausedBeats[pausedBeats.length - 1], awaiting };
        return {
          frame: awaitingBeat,
          reviewToken: candidate.reviewToken,
          beats: [...pausedBeats.slice(0, -1), awaitingBeat],
        };
      };

      const getHistory = async (): Promise<{
        frames: GameFrame[];
        beats: Record<string, GameFrame[]>;
      }> => {
        const readHistory = () =>
          fetch(`/api/sessions/${sessionId}/frame/history`, {
            signal: refresh.signal,
            cache: "no-store",
          });
        const response = await readAsSession(readHistory);
        const body = (await response.json().catch(() => null)) as unknown;
        if (!response.ok) throw new Error(responseMessage(response.status, body));
        const entries =
          body && typeof body === "object" && Array.isArray((body as { frames?: unknown }).frames)
            ? (body as { frames: unknown[] }).frames
            : null;
        if (!entries) throw new Error("THE TURN HISTORY COULD NOT BE READ");
        const frames: GameFrame[] = [];
        for (const entry of entries) {
          const parsed = GameFrameSchema.safeParse(entry);
          if (!parsed.success) throw new Error("THE TURN HISTORY COULD NOT BE READ");
          frames.push(parsed.data);
        }
        const beats = HistoryBeatsSchema.safeParse((body as { beats?: unknown }).beats ?? {});
        if (!beats.success) throw new Error("THE TURN HISTORY COULD NOT BE READ");
        return { frames, beats: beats.data };
      };

      const historyPromise = Promise.resolve(getHistory()).then(
        (value) => ({ status: "fulfilled", value }) as const,
        (cause: unknown) => ({ status: "rejected", reason: cause }) as const
      );
      let historyResult: Awaited<typeof historyPromise>;
      let frameResult:
        | { status: "fulfilled"; value: LiveRead }
        | { status: "rejected"; reason: unknown };
      if (reason === "initial") {
        // Bootstrap the visible frame while history is still allowed to load.
        // Recovery takes the ordered path below so its live snapshot is known
        // to have been read after the history snapshot.
        const framePromise = Promise.resolve(getFrame()).then(
          (value) => ({ status: "fulfilled", value }) as const,
          (cause: unknown) => ({ status: "rejected", reason: cause }) as const
        );
        frameResult = await framePromise;
        if (
          frameResult.status === "fulfilled" &&
          !refresh.signal.aborted &&
          refreshRef.current === refresh
        ) {
          const { frame: initialFrame, beats: initialBeats } = frameResult.value;
          setFrame(settleArt(initialFrame, artOutcomesRef.current));
          if (initialBeats) {
            setBeatsByTurn((all) => withTurnBeats(all, [[initialFrame.turn, initialBeats]]));
          }
          reviewRef.current = { frame: initialFrame, token: frameResult.value.reviewToken };
          setLoading(false);
          setLoadError(null);
        }
        historyResult = await historyPromise;
      } else {
        historyResult = await historyPromise;
        frameResult = await Promise.resolve(getFrame()).then(
          (value) => ({ status: "fulfilled", value }) as const,
          (cause: unknown) => ({ status: "rejected", reason: cause }) as const
        );
      }
      if (refresh.signal.aborted || refreshRef.current !== refresh) return false;
      refreshRef.current = null;

      if (frameResult.status === "rejected") {
        const message =
          frameResult.reason instanceof Error
            ? frameResult.reason.message
            : "THE SAVED FRAME COULD NOT BE READ";
        if (reason === "initial") setLoadError(message);
        else setError(refreshFailure(frameResult.reason));
        setLoading(false);
        return false;
      }

      const live = settleArt(frameResult.value.frame, artOutcomesRef.current);
      const liveBeats = frameResult.value.beats;
      reviewRef.current = { frame: live, token: frameResult.value.reviewToken };
      setFrame((current) =>
        reason === "initial" && current && current.turn > live.turn ? current : live
      );
      setInstantNarration(true);
      setLoadError(null);
      setError(null);
      setLoading(false);
      const beatEntries: Array<[number, GameFrame[]]> = [];
      if (historyResult.status === "fulfilled") {
        const frames = historyResult.value.frames.map((entry) =>
          settleArt(entry, artOutcomesRef.current)
        );
        setHistory((current) => mergeFrames(current, frames));
        for (const [turn, beats] of Object.entries(historyResult.value.beats)) {
          if (Number.isInteger(Number(turn))) beatEntries.push([Number(turn), beats]);
        }
        setHistoryError(false);
      } else {
        setHistoryError(true);
      }
      // The paused turn's beats outrank anything history holds for its turn.
      if (liveBeats) beatEntries.push([live.turn, liveBeats]);
      if (beatEntries.length > 0) {
        const outcomes = artOutcomesRef.current;
        setBeatsByTurn((all) =>
          withTurnBeats(
            all,
            beatEntries.map(([turn, beats]) => [turn, beats.map((b) => settleArt(b, outcomes))])
          )
        );
      }
      return true;
    },
    [sessionId]
  );

  const inspectSessionRecovery = React.useCallback(async (): Promise<
    SessionRecoveryHold | null | undefined
  > => {
    const lifetime = lifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted) return recoveryHoldRef.current;
    recoveryRequestRef.current?.abort();
    const request = new AbortController();
    recoveryRequestRef.current = request;
    setRecoveryChecked(false);
    try {
      const response = await fetch(`/api/sessions/${sessionId}/frame/recovery`, {
        signal: request.signal,
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as unknown;
      const hold = response.ok ? parseSessionRecovery(body) : undefined;
      if (hold === undefined) throw new Error("RECOVERY STATUS IS UNAVAILABLE");
      if (request.signal.aborted || recoveryRequestRef.current !== request) {
        return recoveryHoldRef.current;
      }
      recoveryRequestRef.current = null;
      recoveryHoldRef.current = hold;
      setRecoveryHold(hold);
      setRecoveryChecked(true);
      if (hold) {
        setRecovery({ kind: "unknown" });
      } else if (!pendingTurnRef.current) {
        setRecovery((current) => (current?.kind === "unknown" ? null : current));
      }
      return hold;
    } catch {
      if (lifetime.signal.aborted || request.signal.aborted) return recoveryHoldRef.current;
      recoveryRequestRef.current = null;
      recoveryHoldRef.current = null;
      setRecoveryHold(null);
      setRecoveryChecked(true);
      setRecovery({ kind: "unknown" });
      return undefined;
    }
  }, [sessionId]);

  // Resolves to the turn's outcome, or null when it was superseded or its
  // status could not be read.
  const inspectPending = React.useCallback(
    async (pending: PendingTurn): Promise<RequestStatus["outcome"] | null> => {
      const lifetime = lifetimeRef.current;
      if (!lifetime || lifetime.signal.aborted) return null;
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
      statusRequestRef.current?.abort();
      const statusRequest = new AbortController();
      statusRequestRef.current = statusRequest;
      try {
        const response = await fetch(
          `/api/sessions/${sessionId}/frame/turn/${encodeURIComponent(pending.requestId)}`,
          { signal: statusRequest.signal, cache: "no-store" }
        );
        const body = (await response.json().catch(() => null)) as unknown;
        if (!response.ok) throw new Error("TURN STATUS IS UNAVAILABLE");
        const status = parseRequestStatus(body);
        if (!status || status.requestId !== pending.requestId)
          throw new Error("TURN STATUS IS UNAVAILABLE");
        if (
          statusRequest.signal.aborted ||
          statusRequestRef.current !== statusRequest ||
          pendingTurnRef.current?.requestId !== pending.requestId
        )
          return null;
        statusRequestRef.current = null;

        if (status.outcome === "in_progress") {
          requestIdRef.current = pending.requestId;
          busyRef.current = true;
          setBusy(true);
          setQueuePosition(status.queuePosition ?? null);
          setPendingPlayerLine(pending.opening ? null : pending.text);
          setRecovery({ kind: "in_progress" });
          statusTimerRef.current = setTimeout(() => void inspectPendingRef.current(pending), 750);
          return "in_progress";
        }

        busyRef.current = false;
        setBusy(false);
        setPendingPlayerLine(null);
        resetStream();
        if (status.outcome === "committed") {
          if (status.frame) setFrame(settleArt(status.frame, artOutcomesRef.current));
          await refreshAuthoritative();
          if (pendingTurnRef.current?.requestId !== pending.requestId) return null;
          persistPendingTurn(null);
          failedTurnRef.current = null;
          // A turn held on the stakes confirm committed nothing yet; Rethink
          // hands the draft back, so it stays.
          if (draftRef.current === pending.draft && !pausedOnStakes(status.frame)) updateDraft("");
          requestIdRef.current = null;
          setRecovery(null);
          return "committed";
        }

        if (status.outcome === "reconciled") {
          const refreshed = await refreshAuthoritative();
          if (pendingTurnRef.current?.requestId !== pending.requestId) return null;
          if (!refreshed) {
            setRecovery({ kind: "unknown" });
            return null;
          }
          persistPendingTurn(null);
          requestIdRef.current = null;
          await inspectSessionRecovery();
          if (!recoveryHoldRef.current) setRecovery(null);
          return "reconciled";
        }

        await refreshAuthoritative();
        if (pendingTurnRef.current?.requestId !== pending.requestId) return null;
        const hold = await inspectSessionRecovery();
        if (pendingTurnRef.current?.requestId !== pending.requestId) return null;
        if (status.outcome === "unknown") {
          if (hold === null) setRecovery({ kind: "unknown" });
          return "unknown";
        }

        persistPendingTurn(null);
        failedTurnRef.current = pending;
        requestIdRef.current = null;
        if (hold !== null) return status.outcome;
        setRecovery({ kind: "failed" });
        return status.outcome;
      } catch {
        if (
          lifetime.signal.aborted ||
          statusRequest.signal.aborted ||
          statusRequestRef.current !== statusRequest
        )
          return null;
        statusRequestRef.current = null;
        busyRef.current = false;
        setBusy(false);
        setPendingPlayerLine(null);
        resetStream();
        await refreshAuthoritative();
        const hold = await inspectSessionRecovery();
        if (hold === null) setRecovery({ kind: "unknown" });
        return null;
      }
    },
    [
      inspectSessionRecovery,
      persistPendingTurn,
      refreshAuthoritative,
      resetStream,
      sessionId,
      updateDraft,
    ]
  );
  inspectPendingRef.current = inspectPending;

  React.useEffect(() => {
    if (!sessionId) return;
    const lifetime = new AbortController();
    lifetimeRef.current = lifetime;
    const pending = readPendingTurn(sessionId);
    persistPendingTurn(pending);
    try {
      const restoredDraft =
        window.sessionStorage.getItem(draftKey(sessionId)) ?? pending?.draft ?? "";
      draftRef.current = restoredDraft;
      setDraft(restoredDraft);
    } catch {
      draftRef.current = pending?.draft ?? "";
      setDraft(draftRef.current);
    }
    void refreshAuthoritative("initial");
    // Hold inspection is independent of the optional history read. Starting
    // it now keeps a slow history response from disabling an otherwise ready
    // current frame, while mutations remain blocked until this check settles.
    void inspectSessionRecovery();
    if (pending) void inspectPending(pending);
    return () => {
      lifetime.abort();
      refreshRef.current?.abort();
      statusRequestRef.current?.abort();
      recoveryRequestRef.current?.abort();
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      requestRef.current?.abort();
    };
  }, [inspectPending, inspectSessionRecovery, persistPendingTurn, refreshAuthoritative, sessionId]);

  // Frame stream events ride the session chat channel — the same WS
  // transport (/ws/game/:id) the chat and game views already use.
  const onStreamEvent = React.useCallback(
    (event: BusEvent) => {
      if (event.type === FrameStreamEventTypes.TURN_QUEUED) {
        if (!isFrameTurnQueuedPayload(event.payload)) return;
        if (event.payload.requestId !== requestIdRef.current) return;
        setQueuePosition(event.payload.position);
        return;
      }
      if (event.type === FrameStreamEventTypes.TURN_STARTED) {
        // Only track turns this page initiated (another tab's turn would
        // otherwise strand streamed text with no POST completion to clear it).
        if (
          !busyRef.current ||
          !isFrameTurnStartedPayload(event.payload) ||
          event.payload.requestId !== requestIdRef.current
        )
          return;
        turnTokenRef.current = event.payload.turnToken;
        resetStreamingText();
        setQueuePosition(null);
        return;
      }
      if (event.type === FrameStreamEventTypes.NARRATION_DELTA) {
        if (!isFrameNarrationDeltaPayload(event.payload)) return;
        if (
          event.payload.requestId !== requestIdRef.current ||
          event.payload.turnToken !== turnTokenRef.current
        )
          return;
        // Append-only — the executor never rewinds streamed prose.
        appendStreamingText(event.payload.delta);
      }
      const art = artOutcomeOf(event);
      if (art) {
        // Art can land long after its turn — the player may have taken
        // another turn and that frame is now further up the chat log — or
        // before its frame has arrived at all. Remember the outcome, and
        // patch by frame id everywhere the frame is held; never assume it
        // is the live frame.
        const outcomes = artOutcomesRef.current;
        outcomes.set(art.frameId, art.image);
        const patch = (f: GameFrame) => (f.id === art.frameId ? settleArt(f, outcomes) : f);
        setFrame((f) => (f ? patch(f) : f));
        setHistory((hs) => hs.map(patch));
        setBeatsByTurn((all) => settleBeatsArt(all, outcomes, art.frameId));
        return;
      }
      if (event.type === FrameStreamEventTypes.TURN_FINISHED) {
        if (!isFrameTurnFinishedPayload(event.payload)) return;
        // The stream has ended: commit any delta still waiting on a frame.
        if (event.payload.requestId === requestIdRef.current) flushStreamingText();
        const pending = pendingTurnRef.current;
        if (pending?.requestId === event.payload.requestId) void inspectPending(pending);
        // This page's own decision in flight: its POST response carries the result.
        else if (event.payload.requestId !== requestIdRef.current) void refreshAuthoritative();
      }
    },
    [
      appendStreamingText,
      flushStreamingText,
      inspectPending,
      refreshAuthoritative,
      resetStreamingText,
    ]
  );
  useEventListener(frameChatChannel(sessionId), onStreamEvent);

  React.useEffect(() => {
    if (connectionState !== "connected") {
      connectionLostRef.current = true;
      return;
    }
    if (connectedOnceRef.current || connectionLostRef.current) {
      void refreshAuthoritative().then(() => {
        void inspectSessionRecovery();
        const pending = pendingTurnRef.current;
        if (pending) void inspectPending(pending);
      });
    }
    connectedOnceRef.current = true;
    connectionLostRef.current = false;
  }, [connectionState, inspectPending, inspectSessionRecovery, refreshAuthoritative]);

  const submitTurn = React.useCallback(
    async (intent: string | typeof OPENING_TURN, opts?: { draft?: string; actionId?: string }) => {
      // The opening turn is server-driven: it sends `{ opening: true }`, no
      // text, and shows no player line.
      const opening = typeof intent !== "string";
      const text = opening ? "" : intent;
      const lifetime = lifetimeRef.current;
      if (
        !frame ||
        !lifetime ||
        lifetime.signal.aborted ||
        requestRef.current ||
        decisionOpenRef.current ||
        !recoveryChecked ||
        recoveryHoldRef.current ||
        recovery?.kind === "unknown"
      )
        return false;
      const request = new AbortController();
      const requestId = crypto.randomUUID();
      const pending: PendingTurn = {
        requestId,
        text,
        draft: opts?.draft ?? text,
        expectedTurn: frame.turn,
        opening,
        ...(opts?.actionId ? { actionId: opts.actionId } : {}),
      };
      requestRef.current = request;
      requestIdRef.current = requestId;
      persistPendingTurn(pending);
      busyRef.current = true;
      setBusy(true);
      setFocusDraft(false);
      setError(null);
      // Echo what the player actually typed/chose; the opening turn has no
      // player line.
      setPendingPlayerLine(opening ? null : text);
      try {
        const r = await fetch(`/api/sessions/${sessionId}/frame/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestId,
            ...(opening ? { opening: true } : { text }),
            expectedTurn: frame?.turn ?? 0,
            stakesConfirm: STAKES_CONFIRM,
            ...(pending.actionId ? { actionId: pending.actionId } : {}),
          }),
          signal: request.signal,
        });
        const body = (await r.json().catch(() => null)) as unknown;
        if (lifetime.signal.aborted || request.signal.aborted) return false;
        if (
          !r.ok &&
          (responseCode(body) === "SESSION_RECOVERY_REQUIRED" ||
            responseCode(body) === "FRAME_RECOVERY_REQUIRED" ||
            (body &&
              typeof body === "object" &&
              (body as { recoveryRequired?: unknown }).recoveryRequired === true))
        ) {
          busyRef.current = false;
          setBusy(false);
          setPendingPlayerLine(null);
          resetStream();
          persistPendingTurn(null);
          // Refused before it ran: Try again clears the hold and re-sends it.
          failedTurnRef.current = pending;
          requestIdRef.current = null;
          await refreshAuthoritative();
          await inspectSessionRecovery();
          return false;
        }
        if (
          r.status === 409 &&
          (responseCode(body) === "FRAME_DECISION_PENDING" ||
            responseCode(body) === "FRAME_ALREADY_OPENED")
        ) {
          // A turn paused at DECIDE (this tab missed it — another tab, or a
          // dropped response) owns the next turn. Nothing ran; re-read the
          // live frame so the decision panel takes the input's place. The
          // draft stays for after the decision. Likewise an opening turn
          // another tab already played: re-read the opened session.
          busyRef.current = false;
          setBusy(false);
          setPendingPlayerLine(null);
          resetStream();
          persistPendingTurn(null);
          requestIdRef.current = null;
          await refreshAuthoritative();
          return false;
        }
        const result = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        const parsed = GameFrameSchema.safeParse(result.frame);
        const beats = parsed.success ? parseTurnBeats(parsed.data, result.beats) : null;
        if (!r.ok || !parsed.success || !beats) {
          await inspectPending(pending);
          return false;
        }
        const outcomes = artOutcomesRef.current;
        const next = settleArt(parsed.data, outcomes);
        // A turn paused at DECIDE answers with its last beat (`awaiting`) as
        // the frame. It is not a committed turn yet, so it stays out of
        // history until the decision commits it.
        const paused = answerableAwaiting(next) !== null;
        // Never instant for a played turn. The executor only releases a
        // beat once it is known to be prose, which is moments before this
        // frame lands — so "it streamed" no longer means "the player read
        // it". FrameSurface's reveal carries on from wherever the stream
        // had got to rather than snapping the rest in as a block.
        setInstantNarration(false);
        setFrame(next);
        setBeatsByTurn((all) =>
          withTurnBeats(all, [[next.turn, beats.map((b) => settleArt(b, outcomes))]])
        );
        setDecisionError(null);
        // Mirror the executor's history append (cap 100). `frame` is the
        // copy from before the POST; art may have settled it since.
        setHistory((h) =>
          mergeFrames(h, paused ? [settleArt(frame, outcomes)] : [settleArt(frame, outcomes), next])
        );
        setTargetEnemyId(null);
        setChoiceId(null);
        persistPendingTurn(null);
        failedTurnRef.current = null;
        // A turn held on "Roll or Rethink?" has not rolled or committed;
        // Rethink returns the draft to the input, so it is kept until the
        // roll goes through. Push/resist pauses come after the roll and
        // clear it as before.
        const heldOnStakes = pausedOnStakes(next);
        if (draftRef.current === pending.draft && !heldOnStakes) updateDraft("");
        requestIdRef.current = null;
        busyRef.current = false;
        setBusy(false);
        setPendingPlayerLine(null);
        resetStream();
        setRecovery(null);
        // False tells ParserInput to keep its text (it clears on true).
        return !heldOnStakes;
      } catch {
        if (!lifetime.signal.aborted && !request.signal.aborted) await inspectPending(pending);
        return false;
      } finally {
        if (requestRef.current === request) requestRef.current = null;
      }
    },
    [
      frame,
      inspectPending,
      inspectSessionRecovery,
      persistPendingTurn,
      recovery?.kind,
      recoveryChecked,
      refreshAuthoritative,
      resetStream,
      sessionId,
      updateDraft,
    ]
  );

  // Auto-run the opening turn: a fresh session projects turn 0 with no
  // narration — the GM should frame the opening scene unprompted.
  const introStartedRef = React.useRef(false);
  React.useEffect(() => {
    if (
      !frame ||
      !recoveryChecked ||
      recoveryHoldRef.current ||
      pendingTurnRef.current ||
      recovery ||
      introStartedRef.current
    )
      return;
    if (isOpeningFrame(frame)) {
      introStartedRef.current = true;
      void submitTurn(OPENING_TURN, { draft: "" });
    }
  }, [frame, recovery, recoveryChecked, submitTurn]);

  const onSubmit = React.useCallback(
    (s: ParserSubmission) => {
      const target = targetEnemyId && frame?.combat?.enemies.find((e) => e.id === targetEnemyId);
      const item = frame?.sceneType === "shop" && frame.shop?.items.find((i) => i.id === choiceId);
      const text = target
        ? `${s.text} (target: ${target.name} [${target.id}])`
        : item
          ? `${s.text} (item: ${item.name} [${item.id}])`
          : s.text;
      setSubmitSignal((n) => n + 1);
      return submitTurn(text, { draft: s.text, actionId: s.action?.id });
    },
    [submitTurn, targetEnemyId, choiceId, frame]
  );

  const onDialogueResponse = React.useCallback(
    (id: string) => {
      setChoiceId(id);
      const r = frame?.dialogue?.responses.find((x) => x.id === id);
      if (!r) return;
      setSubmitSignal((n) => n + 1);
      void submitTurn(r.text, { draft: r.text });
    },
    [frame, submitTurn]
  );

  const onRestOption = React.useCallback(
    (id: string) => {
      setChoiceId(id);
      const o = frame?.rest?.options.find((x) => x.id === id);
      if (!o) return;
      setSubmitSignal((n) => n + 1);
      void submitTurn(o.label, { draft: o.label });
    },
    [frame, submitTurn]
  );

  // ── Decision (#863 Phase 1, W3b) ────────────────────────────────────
  // A turn paused on a push or resist offer (or, before its roll, on the
  // stakes confirm) is answered in the turn log: its live decision row is the
  // DecisionPanel (#1291 M2.1b). The answer POSTs /frame/turn/decision, which runs the
  // decision's tool, narrates and commits the turn; its narration streams
  // in under the outcome beats (keyed by the decision's requestId) and the
  // returned beats replace the paused ones. A failed answer keeps the panel
  // open with the error in it.
  const liveDecision = answerableAwaiting(frame);
  decisionOpenRef.current = liveDecision !== null;

  const submitDecision = React.useCallback(
    async (choice: DecisionChoice) => {
      const lifetime = lifetimeRef.current;
      const awaiting = answerableAwaiting(frame);
      if (
        !frame ||
        !awaiting ||
        !lifetime ||
        lifetime.signal.aborted ||
        requestRef.current ||
        !recoveryChecked ||
        recoveryHoldRef.current ||
        recovery?.kind === "unknown"
      )
        return;
      const request = new AbortController();
      const requestId = crypto.randomUUID();
      requestRef.current = request;
      requestIdRef.current = requestId;
      busyRef.current = true;
      setBusy(true);
      setDecisionBusy(true);
      // Roll closes the stakes panel now, not when the turn lands (#577 S4).
      setRollingStakes(choice === "roll");
      setFocusDraft(false);
      setDecisionError(null);
      setError(null);
      // The reel collapses the answered decision while its narration streams.
      setDecisionChoices((all) => ({
        ...all,
        [awaiting.decisionId]: choice === "accept" || choice === "rethink" ? "decline" : "commit",
      }));
      // A failed answer reopens the decision in the reel (#1106). An abort
      // (unmount, lifetime end) never rolls back — nothing is left to show it.
      const decisionId = awaiting.decisionId;
      const rollBack = () =>
        setDecisionChoices((all) => {
          if (!(decisionId in all)) return all;
          const rest = { ...all };
          delete rest[decisionId];
          return rest;
        });
      const settle = () => {
        if (requestIdRef.current === requestId) requestIdRef.current = null;
        busyRef.current = false;
        setBusy(false);
        setDecisionBusy(false);
        setRollingStakes(false);
        resetStream();
      };
      try {
        const r = await fetch(`/api/sessions/${sessionId}/frame/turn/decision`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requestId, decisionId: awaiting.decisionId, choice }),
          signal: request.signal,
        });
        const body = (await r.json().catch(() => null)) as unknown;
        if (lifetime.signal.aborted || request.signal.aborted) return;
        if (!r.ok) {
          settle();
          rollBack();
          const code = responseCode(body);
          const recoveryRequired =
            code === "SESSION_RECOVERY_REQUIRED" ||
            code === "FRAME_RECOVERY_REQUIRED" ||
            (body &&
              typeof body === "object" &&
              (body as { recoveryRequired?: unknown }).recoveryRequired === true);
          if (recoveryRequired) {
            await refreshAuthoritative();
            await inspectSessionRecovery();
            return;
          }
          if (code === "FRAME_DECISION_STALE") {
            // Answered elsewhere (another tab, a dropped response): not an
            // error — the current state says what happened, so re-sync to it.
            await refreshAuthoritative();
            return;
          }
          setDecisionError(decisionErrorMessage(r.status, body));
          return;
        }
        const result = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        const parsed = GameFrameSchema.safeParse(result.frame);
        if (choice === "rethink" && result.rethink === true && parsed.success) {
          // Rethink committed no turn: the frame is the pre-turn projection,
          // whose turn the next submission expects. The stakes beat goes; the
          // draft (kept through the pause) returns to the input with focus.
          const next = settleArt(parsed.data, artOutcomesRef.current);
          const pausedTurn = frame.turn;
          setInstantNarration(true);
          setFrame(next);
          setBeatsByTurn((all) => {
            if (pausedTurn === next.turn || !(pausedTurn in all)) return all;
            const rest = { ...all };
            delete rest[pausedTurn];
            return rest;
          });
          setDecisionChoices((all) => {
            if (!(decisionId in all)) return all;
            const rest = { ...all };
            delete rest[decisionId];
            return rest;
          });
          setHistory((h) => mergeFrames(h, [next]));
          setRecovery(null);
          setFocusDraft(true);
          settle();
          return;
        }
        const beats = parsed.success ? parseTurnBeats(parsed.data, result.beats) : null;
        if (!parsed.success || !beats) {
          settle();
          rollBack();
          setDecisionError("THE DECISION RESPONSE COULD NOT BE READ");
          await refreshAuthoritative();
          return;
        }
        const outcomes = artOutcomesRef.current;
        const next = settleArt(parsed.data, outcomes);
        setInstantNarration(false);
        setFrame(next);
        setBeatsByTurn((all) =>
          withTurnBeats(all, [[next.turn, beats.map((b) => settleArt(b, outcomes))]])
        );
        // A rolled stakes pause can pause again on push/resist: not committed
        // yet, so it stays out of history until that decision commits it.
        if (!answerableAwaiting(next)) setHistory((h) => mergeFrames(h, [next]));
        // The roll ran: the action the draft held is spent.
        if (choice === "roll") updateDraft("");
        setTargetEnemyId(null);
        setChoiceId(null);
        setRecovery(null);
        settle();
      } catch {
        if (lifetime.signal.aborted || request.signal.aborted) return;
        settle();
        rollBack();
        setDecisionError("THE DECISION COULD NOT BE SENT — TRY AGAIN");
      } finally {
        if (requestRef.current === request) requestRef.current = null;
      }
    },
    [
      frame,
      inspectSessionRecovery,
      recovery?.kind,
      recoveryChecked,
      refreshAuthoritative,
      resetStream,
      sessionId,
      updateDraft,
    ]
  );

  // Try again — the one way forward from a failed turn. Re-read the current
  // state; settle a pending turn whose outcome is unknown (it may have landed
  // after all); clear any recovery hold against what was just read (a failed
  // opening turn has no frame to name: `frameId: null`, turn 0); then queue
  // the failed turn — or the opening turn — to send again, draft restored,
  // but only while the re-read state is still at the failed turn's
  // `expectedTurn` (a moved turn means it may have committed).
  const tryAgain = React.useCallback(async () => {
    const lifetime = lifetimeRef.current;
    if (!lifetime || lifetime.signal.aborted || retryingRef.current || requestRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    setError(null);
    try {
      const pending = pendingTurnRef.current;
      const failed = pending ?? failedTurnRef.current;
      if (!(await refreshAuthoritative()) || lifetime.signal.aborted) return;
      let hold = await inspectSessionRecovery();
      if (hold === undefined || lifetime.signal.aborted) return;
      if (!hold && pending) {
        const outcome = await inspectPending(pending);
        // It landed, is still running, or its status is unreadable: the
        // page already shows that — nothing to send again.
        if (outcome !== "failed" && outcome !== "unknown") return;
        hold = recoveryHoldRef.current;
      }
      if (hold) {
        const review = reviewRef.current;
        if (!review) return;
        const opening = isOpeningFrame(review.frame);
        const response = await fetch(`/api/sessions/${sessionId}/frame/recovery`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recoveryId: hold.recoveryId,
            frameId: opening ? null : review.frame.id,
            turn: opening ? 0 : review.frame.turn,
            reviewToken: review.token,
            reviewed: true,
          }),
        });
        if (lifetime.signal.aborted) return;
        if (!response.ok) {
          // The state moved under the review: re-read it. While a hold
          // remains, the line stays for another try.
          await refreshAuthoritative();
          if ((await inspectSessionRecovery()) !== null) return;
        }
        recoveryHoldRef.current = null;
        setRecoveryHold(null);
        setRecoveryChecked(true);
      }
      persistPendingTurn(null);
      failedTurnRef.current = null;
      requestIdRef.current = null;
      setRecovery(null);
      const live = reviewRef.current?.frame;
      if (failed && (!live || live.turn !== failed.expectedTurn)) {
        // The state moved past the failed turn's expected turn: it (or
        // another turn) committed after all. Sending it again would apply
        // the action twice under the new turn, so nothing is re-sent — the
        // page shows the current state and the draft stays the player's.
        setFocusDraft(true);
      } else if (failed?.opening || (!failed && live && isOpeningFrame(live))) {
        setQueuedRetry({ opening: true });
      } else if (failed) {
        if (!draftRef.current) updateDraft(failed.draft);
        setQueuedRetry({
          opening: false,
          text: failed.text,
          draft: failed.draft,
          ...(failed.actionId ? { actionId: failed.actionId } : {}),
        });
      } else {
        // Nothing to send again (a push's hold): the draft is the player's.
        setFocusDraft(true);
      }
    } catch {
      if (!lifetime.signal.aborted) {
        await refreshAuthoritative();
        await inspectSessionRecovery();
      }
    } finally {
      retryingRef.current = false;
      if (!lifetime.signal.aborted) setRetrying(false);
    }
  }, [
    inspectPending,
    inspectSessionRecovery,
    persistPendingTurn,
    refreshAuthoritative,
    sessionId,
    updateDraft,
  ]);

  // Send the queued retry once nothing blocks a new turn (submitTurn reads
  // the cleared hold only after the render that clears it).
  React.useEffect(() => {
    if (!queuedRetry || !frame || busy || !recoveryChecked || recoveryHoldRef.current || recovery)
      return;
    // Cleared even if submitTurn drops it: a turn already in flight (the
    // opening turn's auto-run) is the retry.
    setQueuedRetry(null);
    if (queuedRetry.opening) {
      introStartedRef.current = true;
      void submitTurn(OPENING_TURN, { draft: "" });
      return;
    }
    void submitTurn(queuedRetry.text, {
      draft: queuedRetry.draft,
      actionId: queuedRetry.actionId,
    });
  }, [busy, frame, queuedRetry, recovery, recoveryChecked, recoveryHold, submitTurn]);

  const connectionProblem =
    connectionState === "error" || (connectionState === "disconnected" && !loading);
  const recoveryBlocksInput =
    !recoveryChecked || Boolean(recoveryHold) || recovery?.kind === "unknown";
  // Every failure state ends the chat log on the Try again line — a failed
  // or unconfirmed turn, a recovery hold, or a current state that could not
  // be re-read. Never a banner, and never no way forward.
  const turnFailed =
    !busy &&
    (Boolean(recoveryHold) ||
      recovery?.kind === "failed" ||
      recovery?.kind === "unknown" ||
      error !== null);
  const onTryAgain = React.useCallback(() => void tryAgain(), [tryAgain]);
  // A failed re-read names what went wrong; a game that is gone or another
  // player's links home, since no retry can fix it.
  const turnFailure = React.useMemo(
    () =>
      turnFailed
        ? {
            onRetry: onTryAgain,
            retrying,
            ...(error ? { message: error.message } : {}),
            ...(error?.home ? { homeHref: "/" } : {}),
          }
        : undefined,
    [error, onTryAgain, retrying, turnFailed]
  );
  // A new turn in flight types its prose over the previous frame, as a
  // single beat; the previous turn's reel would stack it under old beats.
  const turnInFlight = busy && !decisionBusy;
  const liveBeats =
    frame && !turnInFlight ? reelBeatsFor(frame, beatsByTurn[frame.turn]) : undefined;
  // The log: every held past turn, oldest first, then the live frame.
  const logFrames = React.useMemo(
    () => (frame ? logFramesFor(history, frame, beatsByTurn) : undefined),
    [history, frame, beatsByTurn]
  );
  // The log's live decision row answers through this. Withheld while a
  // recovery blocks input or a Roll is already playing: the row then reads
  // as its settled line. A click on a decision that is no longer the live
  // one is dropped.
  const liveDecisionKind = liveDecision?.kind;
  const liveDecisionId = liveDecision?.decisionId;
  const onDecide = React.useCallback(
    (decisionId: string, choice: BeatDecisionChoice) => {
      if (!liveDecisionKind || decisionId !== liveDecisionId) return;
      void submitDecision(
        liveDecisionKind === "stakes_confirm"
          ? choice === "commit"
            ? "roll"
            : "rethink"
          : choice === "commit"
            ? liveDecisionKind === "push"
              ? "push"
              : "resist"
            : "accept"
      );
    },
    [liveDecisionId, liveDecisionKind, submitDecision]
  );
  const decisionAnswerable = liveDecision !== null && !recoveryBlocksInput && !rollingStakes;
  const decisionState = React.useMemo(
    () => ({
      submitting: decisionBusy,
      error: decisionError ?? undefined,
      currentTier: frame?.resolution?.tier,
      newTracker: frame?.stressCosts?.newTracker,
    }),
    [decisionBusy, decisionError, frame?.resolution?.tier, frame?.stressCosts?.newTracker]
  );

  return (
    <main className="flex h-screen w-screen items-center justify-center bg-black">
      <div className="flex h-[768px] w-[1024px] max-h-screen max-w-screen flex-col">
        {connectionProblem && (
          <div
            role="status"
            className="mx-2 mt-2 flex flex-shrink-0 flex-wrap items-center justify-between gap-2 break-words border-pixel border-[var(--warning)] bg-black px-3 py-1 font-pixel text-[9px] text-[var(--warning)] [overflow-wrap:anywhere]"
          >
            <span>LIVE UPDATES DISCONNECTED — CURRENT STATE MAY HAVE CHANGED</span>
            <button type="button" className="underline" onClick={reconnect}>
              RECONNECT
            </button>
          </div>
        )}
        {historyError && frame && (
          <div
            role="alert"
            className="mx-2 mt-2 flex flex-shrink-0 flex-wrap items-center justify-between gap-2 break-words border-pixel border-[var(--warning)] bg-black px-3 py-1 font-pixel text-[9px] text-[var(--warning)] [overflow-wrap:anywhere]"
          >
            <span>TURN HISTORY COULD NOT BE LOADED</span>
            <button
              type="button"
              className="underline"
              onClick={() => void refreshAuthoritative("history")}
            >
              RETRY
            </button>
          </div>
        )}
        <div className="relative min-h-0 flex-1">
          {frame ? (
            <div className="h-full">
              <FrameSurface
                frame={frame}
                busy={busy}
                busyLabel={
                  queuePosition ? `WAITING FOR TURN — POSITION ${queuePosition}` : undefined
                }
                draft={draft}
                onDraftChange={updateDraft}
                focusInput={focusDraft}
                controlsDisabled={retrying || recoveryBlocksInput || liveDecision !== null}
                turnFailure={turnFailure}
                streamingText={busy ? streamingText : undefined}
                pendingPlayerLine={busy ? pendingPlayerLine : null}
                instantNarration={instantNarration}
                submitSignal={submitSignal}
                frames={logFrames}
                beats={liveBeats}
                onDecide={decisionAnswerable ? onDecide : undefined}
                decisionState={decisionState}
                decisionChoices={decisionChoices}
                targetEnemyId={targetEnemyId}
                selectedChoiceId={choiceId}
                onTargetEnemy={setTargetEnemyId}
                onSelectDialogueResponse={onDialogueResponse}
                onSelectShopItem={setChoiceId}
                onSelectRestOption={onRestOption}
                onSubmit={onSubmit}
              />
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center font-pixel text-[10px] tracking-widest text-[var(--error)]"
            >
              <span className="max-w-full break-words [overflow-wrap:anywhere]">{loadError}</span>
              <button
                type="button"
                className="border-pixel border-[var(--error)] px-3 py-2"
                onClick={() => void refreshAuthoritative("initial")}
              >
                RETRY LOAD
              </button>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center px-4 text-center font-pixel text-[10px] tracking-widest text-[var(--accent)]">
              ◆ LOADING FRAME ◆
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
