/**
 * Frame-turn streaming events — published on the session's chat channel
 * (`session:{id}:chat`) by the frame executor while a turn resolves, so
 * the frame page can render narration live instead of a dead "GM
 * considers" pulse for 30-90s.
 *
 * The whole-frame contract is unchanged: POST /frame/turn still returns
 * the complete GameFrame. These events are a live preview only — the
 * page swaps to the returned frame on POST completion.
 *
 * Transport: the existing eventBus → ws-adapter bridge. The adapter
 * already forwards `session:*:chat` to every connected /ws/game/:id
 * client, and the gameplay-events sink ignores unmapped types, so
 * deltas never hit the training DB.
 *
 * This module is dependency-free on purpose: the client page imports
 * the constants/types/guards directly. The one import is type-only and
 * erased at build time.
 */

import type { FrameResolution, GameFrame } from "@mythxengine/types";

export const FrameStreamEventTypes = {
  TURN_QUEUED: "FRAME_TURN_QUEUED",
  TURN_STARTED: "FRAME_TURN_STARTED",
  NARRATION_DELTA: "FRAME_NARRATION_DELTA",
  BEAT_COMMITTED: "FRAME_BEAT_COMMITTED",
  STAKES_BEAT: "FRAME_STAKES_BEAT",
  TURN_FINISHED: "FRAME_TURN_FINISHED",
  IMAGE_READY: "FRAME_IMAGE_READY",
  IMAGE_UNAVAILABLE: "FRAME_IMAGE_UNAVAILABLE",
} as const;

export interface FrameTurnQueuedPayload {
  requestId: string;
  /** One-based position including any active turn. */
  position: number;
}

export interface FrameTurnStartedPayload {
  /** Durable operation identity shared with the HTTP request ledger. */
  requestId: string;
  /** Correlates all stream events of one executor run. */
  turnToken: string;
  /** The frame turn number being resolved. */
  turn: number;
}

export interface FrameNarrationDeltaPayload {
  requestId: string;
  turnToken: string;
  /**
   * Text chunk to APPEND. Deltas are append-only, and a step's text is
   * only ever emitted once that step is known to have made no tool
   * calls — so nothing the player reads is ever retracted, and the
   * model's reasoning about which clock or NPC it is about to look up
   * never reaches them in the first place.
   */
  delta: string;
}

/**
 * One roll's outcome beat, published the moment the roll returns (#863
 * Phase 1, S1b) — before the turn commits, so the mechanical result lands
 * while the GM is still narrating. A live preview like the deltas: the
 * POST's committed `beats` stay authoritative.
 */
export interface FrameBeatCommittedPayload {
  requestId: string;
  turnToken: string;
  turn: number;
  /**
   * 0-based, in call order. Matches the committed outcome beat whose id is
   * `${frame.id}-b${index}`.
   */
  index: number;
  resolution: FrameResolution;
}

/**
 * The turn paused at STAKES (#577 S4): its first roll is held for a
 * "Roll or Rethink?" confirm. `beat` is the stakes beat (beatKind
 * "stakes", carrying the stakes_confirm `awaiting`), the same one the POST
 * returns and `worldState.pendingTurn` keeps.
 */
export interface FrameStakesBeatPayload {
  requestId: string;
  turnToken: string;
  turn: number;
  beat: GameFrame;
}

export interface FrameTurnFinishedPayload {
  requestId: string;
  turnToken: string;
  turn: number;
  status: "ok" | "error";
}

/**
 * Scene art finished generating for a frame that already shipped with
 * `image.status: "pending"`.
 *
 * This is the half that makes "narration never waits on art" true rather
 * than aspirational: the turn returns immediately, generation runs
 * detached, and the viewport swaps the image in when it lands. Addressed
 * by `frameId` — NOT by turn number — because the player may have taken
 * more turns by the time art arrives, and a late image must patch the
 * frame it belongs to (wherever it sits in the chat log) instead of the
 * live one.
 */
export interface FrameImageReadyPayload {
  /** GameFrame.id the art belongs to. */
  frameId: string;
  url: string;
  caption?: string;
}

/**
 * Scene art is not coming for a frame that shipped `image.status:
 * "pending"` — no usable image provider, a failed or timed-out
 * generation, or one that produced no image. The other terminal outcome
 * to `FrameImageReadyPayload`: the stored frame already reads
 * `status: "none"`, and the page patches its copy to match so the
 * scene band keeps its space and shows the placeholder instead of
 * pulsing CONJURING for art that will never land. Addressed by
 * `frameId` for the same reason.
 */
export interface FrameImageUnavailablePayload {
  /** GameFrame.id whose slot resolved to `none`. */
  frameId: string;
}

/** The session chat channel the frame stream events ride on. */
export function frameChatChannel(sessionId: string): string {
  return `session:${sessionId}:chat`;
}

export function isFrameTurnStartedPayload(p: unknown): p is FrameTurnStartedPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameTurnStartedPayload).requestId === "string" &&
    typeof (p as FrameTurnStartedPayload).turnToken === "string" &&
    typeof (p as FrameTurnStartedPayload).turn === "number"
  );
}

export function isFrameTurnQueuedPayload(p: unknown): p is FrameTurnQueuedPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameTurnQueuedPayload).requestId === "string" &&
    typeof (p as FrameTurnQueuedPayload).position === "number"
  );
}

export function isFrameTurnFinishedPayload(p: unknown): p is FrameTurnFinishedPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameTurnFinishedPayload).requestId === "string" &&
    typeof (p as FrameTurnFinishedPayload).turnToken === "string" &&
    typeof (p as FrameTurnFinishedPayload).turn === "number" &&
    ((p as FrameTurnFinishedPayload).status === "ok" ||
      (p as FrameTurnFinishedPayload).status === "error")
  );
}

export function isFrameBeatCommittedPayload(p: unknown): p is FrameBeatCommittedPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameBeatCommittedPayload).requestId === "string" &&
    typeof (p as FrameBeatCommittedPayload).turnToken === "string" &&
    typeof (p as FrameBeatCommittedPayload).turn === "number" &&
    typeof (p as FrameBeatCommittedPayload).index === "number" &&
    typeof (p as FrameBeatCommittedPayload).resolution === "object" &&
    (p as FrameBeatCommittedPayload).resolution !== null
  );
}

export function isFrameStakesBeatPayload(p: unknown): p is FrameStakesBeatPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameStakesBeatPayload).requestId === "string" &&
    typeof (p as FrameStakesBeatPayload).turnToken === "string" &&
    typeof (p as FrameStakesBeatPayload).turn === "number" &&
    typeof (p as FrameStakesBeatPayload).beat === "object" &&
    (p as FrameStakesBeatPayload).beat !== null &&
    (p as FrameStakesBeatPayload).beat.beatKind === "stakes"
  );
}

export function isFrameNarrationDeltaPayload(p: unknown): p is FrameNarrationDeltaPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameNarrationDeltaPayload).requestId === "string" &&
    typeof (p as FrameNarrationDeltaPayload).turnToken === "string" &&
    typeof (p as FrameNarrationDeltaPayload).delta === "string"
  );
}

export function isFrameImageReadyPayload(p: unknown): p is FrameImageReadyPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameImageReadyPayload).frameId === "string" &&
    typeof (p as FrameImageReadyPayload).url === "string"
  );
}

export function isFrameImageUnavailablePayload(p: unknown): p is FrameImageUnavailablePayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameImageUnavailablePayload).frameId === "string"
  );
}
