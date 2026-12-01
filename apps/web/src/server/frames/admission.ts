/** Admission for the frame HTTP surface in one server process. */
import type { PendingTurn, SessionState } from "@mythxengine/types";

export class FrameRequestError extends Error {
  constructor(
    message: string,
    public readonly status: 404 | 409,
    public readonly code:
      | "FRAME_BUSY"
      | "FRAME_STALE"
      | "FRAME_DECISION_PENDING"
      | "FRAME_DECISION_STALE"
      | "FRAME_DECISION_MISMATCH"
      | "FRAME_DECISION_REFUSED"
      | "FRAME_ALREADY_OPENED"
      | "SESSION_NOT_FOUND"
  ) {
    super(message);
    this.name = "FrameRequestError";
  }
}

// Next can bundle the turn and push routes separately. Keep ownership on the
// process global so both routes (and development module reloads) share it.
// This is deliberately not a cross-process lock or a durable request ledger.
const host = globalThis as typeof globalThis & {
  __mythxengineFrameMutations?: Set<string>;
};
const activeSessions = (host.__mythxengineFrameMutations ??= new Set<string>());

/** Reject, rather than queue, an action based on a frame being changed. */
export async function withFrameMutation<T>(sessionId: string, run: () => Promise<T>): Promise<T> {
  if (activeSessions.has(sessionId)) {
    throw new FrameRequestError("A frame action is already in progress.", 409, "FRAME_BUSY");
  }
  activeSessions.add(sessionId);
  try {
    return await run();
  } finally {
    activeSessions.delete(sessionId);
  }
}

/** Check after admission, before any model call or lifecycle/tool mutation. */
export function assertFrameTurn(session: SessionState | null, expectedTurn: number): void {
  if (!session) {
    throw new FrameRequestError("Session not found", 404, "SESSION_NOT_FOUND");
  }
  const world = session.worldState as { frameTurn?: number } | null | undefined;
  if ((world?.frameTurn ?? 0) !== expectedTurn) {
    throw new FrameRequestError(
      "The current frame has changed. Reload before acting.",
      409,
      "FRAME_STALE"
    );
  }
  // A turn paused at DECIDE owns the next turn number until the player
  // answers it; a new turn would play over it (#863 Phase 1, S3).
  if (session.worldState?.pendingTurn) {
    throw new FrameRequestError(
      "A decision is waiting on the current turn. Answer it before acting.",
      409,
      "FRAME_DECISION_PENDING"
    );
  }
}

/**
 * The opening turn is valid only on a session that has not opened: turn 0
 * with no narration. Call after assertFrameTurn, under the mutation lock.
 */
export function assertOpeningTurn(session: SessionState): void {
  const world = session.worldState as
    | { frameTurn?: number; lastFrame?: { narration?: unknown } }
    | null
    | undefined;
  const narration = world?.lastFrame?.narration;
  if ((world?.frameTurn ?? 0) !== 0 || (typeof narration === "string" && narration !== "")) {
    throw new FrameRequestError(
      "The session has already opened. Reload before acting.",
      409,
      "FRAME_ALREADY_OPENED"
    );
  }
}

/**
 * A paused turn's answer: spend stress on the offer, take the roll as it
 * fell, or — on a stakes pause — roll as framed.
 */
export const FRAME_DECISION_CHOICES = ["push", "resist", "accept", "roll", "rethink"] as const;
export type FrameDecisionChoice = (typeof FRAME_DECISION_CHOICES)[number];

/**
 * Check a decision against the paused turn it answers, before any tool runs
 * (#863 Phase 1, S3). Returns the paused turn. 409 when nothing is paused,
 * the decision id is not the one the turn waits on (unknown, or already
 * answered), or the choice is not the offer's: a push answers only a push
 * offer, a resist only a resist offer; accept answers either. A turn whose
 * push or resist answer is recorded (its narration failed) takes only that
 * same answer; a recorded accept may be replaced, since it ran no tool.
 *
 * A STAKES pause (#577 S4) takes only "roll" or "rethink", and both answer
 * only a STAKES pause: push, resist and accept have no roll to answer yet,
 * and a push or resist offer has nothing held to roll or drop. Once the held
 * roll has run (a recorded "roll" whose continuation never committed), the
 * dice are spent: "rethink" can no longer drop the turn.
 */
export function assertFrameDecision(
  session: SessionState | null,
  decisionId: string,
  choice: FrameDecisionChoice
): PendingTurn {
  if (!session) {
    throw new FrameRequestError("Session not found", 404, "SESSION_NOT_FOUND");
  }
  const pending = session.worldState?.pendingTurn;
  if (!pending || pending.awaiting.decisionId !== decisionId) {
    throw new FrameRequestError(
      "That decision is not waiting on this session. Reload before acting.",
      409,
      "FRAME_DECISION_STALE"
    );
  }
  const kind = pending.awaiting.kind;
  if (pending.phase === "stakes") {
    if (kind !== "stakes_confirm" || (choice !== "roll" && choice !== "rethink")) {
      throw new FrameRequestError(
        `The turn is waiting on a ${kind} decision; "${choice}" does not answer it.`,
        409,
        "FRAME_DECISION_MISMATCH"
      );
    }
    if (choice === "rethink" && pending.answer) {
      throw new FrameRequestError(
        `This decision was already answered with "${pending.answer.choice}"; "${choice}" cannot replace it.`,
        409,
        "FRAME_DECISION_MISMATCH"
      );
    }
    return pending;
  }
  const answerable = kind === "push" || kind === "resist";
  if (
    !answerable ||
    choice === "roll" ||
    choice === "rethink" ||
    (choice !== "accept" && choice !== kind)
  ) {
    throw new FrameRequestError(
      `The turn is waiting on a ${kind} decision; "${choice}" does not answer it.`,
      409,
      "FRAME_DECISION_MISMATCH"
    );
  }
  // Answered already, but its narration never committed. A push or resist
  // answer locks the decision — its tool has already run, so only the same
  // answer may resume it. An accept ran no tool and spent nothing, so a push
  // or resist may still replace it.
  if (pending.answer && pending.answer.choice !== "accept" && pending.answer.choice !== choice) {
    throw new FrameRequestError(
      `This decision was already answered with "${pending.answer.choice}"; "${choice}" cannot replace it.`,
      409,
      "FRAME_DECISION_MISMATCH"
    );
  }
  return pending;
}
