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
 * the constants/types/guards directly.
 */

export const FrameStreamEventTypes = {
  TURN_STARTED: "FRAME_TURN_STARTED",
  NARRATION_DELTA: "FRAME_NARRATION_DELTA",
  TURN_FINISHED: "FRAME_TURN_FINISHED",
} as const;

export interface FrameTurnStartedPayload {
  /** Correlates all stream events of one executor run. */
  turnToken: string;
  /** The frame turn number being resolved. */
  turn: number;
}

export interface FrameNarrationDeltaPayload {
  turnToken: string;
  /** Text chunk to append (or to replace with, when `reset` is set). */
  delta: string;
  /**
   * Replace the accumulated text with `delta` instead of appending.
   * Emitted when a new model step starts after earlier steps already
   * streamed text — the frame's narration is the LAST step's text
   * (`result.text`), so earlier-step text must be discarded.
   */
  reset?: boolean;
}

export interface FrameTurnFinishedPayload {
  turnToken: string;
  turn: number;
  status: "ok" | "error";
}

/** The session chat channel the frame stream events ride on. */
export function frameChatChannel(sessionId: string): string {
  return `session:${sessionId}:chat`;
}

export function isFrameTurnStartedPayload(p: unknown): p is FrameTurnStartedPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameTurnStartedPayload).turnToken === "string" &&
    typeof (p as FrameTurnStartedPayload).turn === "number"
  );
}

export function isFrameNarrationDeltaPayload(p: unknown): p is FrameNarrationDeltaPayload {
  return (
    typeof p === "object" &&
    p !== null &&
    typeof (p as FrameNarrationDeltaPayload).turnToken === "string" &&
    typeof (p as FrameNarrationDeltaPayload).delta === "string"
  );
}
