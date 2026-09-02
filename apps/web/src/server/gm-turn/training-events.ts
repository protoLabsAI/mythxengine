/**
 * Training-corpus turn markers, shared by the play paths.
 *
 * `gameplay_events` rows are grouped by `turn_id`, which the sink reads
 * from `meta.causedBy` (packages/storage/src/training/sink.ts). A turn
 * that never emits `CHAT_TURN_STARTED` produces rows with `turn_id = NULL`
 * that the export pipeline cannot group — so the turn is effectively
 * absent from the corpus.
 *
 * That is what has been happening to the frame loop. `/api/chat` has
 * emitted these since cc-2.18; the frame executor never did. Since the
 * frame surface became the game (handoffs/036), the corpus has been
 * collecting from the path players *don't* use.
 *
 * `startTrainingTurn` stamps `ctx.currentTurnId` as well as emitting, so
 * any tool that publishes its own BusEvent during the turn lands under the
 * same id.
 *
 * Every path here is best-effort: a training-capture failure must never
 * fail a turn the player is waiting on.
 */

import { createHash, randomUUID } from "crypto";
import { EventTypes, GameChannels, type ToolContext } from "@mythxengine/tools";
import { getEventBus } from "../eventBus";

export interface TrainingTurnHandle {
  /** Correlation id for every row this turn produces. */
  turnId: string;
  /**
   * Close the turn. Safe to call more than once — only the first emits,
   * so a caller can pair this in both a success path and a catch without
   * double-counting.
   */
  finish(details: {
    outcome: "ok" | "error" | "capped";
    finishReason?: string;
    stepCount?: number;
    stepCap?: number;
    toolsUsed?: string[];
  }): void;
}

/**
 * Open a training turn: stamp the context, emit `CHAT_TURN_STARTED`, and
 * hand back the id plus its paired close.
 */
export function startTrainingTurn(
  ctx: ToolContext & { currentTurnId?: string },
  opts: {
    sessionId: string;
    /** Full system prompt — hashed so a prompt change partitions the dataset. */
    systemPrompt: string;
    /** Which loop produced this turn. Lets the export separate them. */
    transport: "chat" | "frame";
    role?: string;
    messageCount?: number;
    worldPackId?: string | null;
    activeActNumber?: number;
  }
): TrainingTurnHandle {
  const turnId = randomUUID();
  const stateChannel = GameChannels.state(opts.sessionId);

  // Tools that emit their own BusEvents read this to set
  // `meta.causedBy`, which is what groups their rows under this turn.
  ctx.currentTurnId = turnId;

  const systemPromptHash = `sha256:${createHash("sha256")
    .update(opts.systemPrompt)
    .digest("hex")
    .slice(0, 16)}`;

  try {
    getEventBus().publish(stateChannel, {
      id: `chat-turn-started-${turnId}`,
      type: EventTypes.CHAT_TURN_STARTED,
      channel: stateChannel,
      timestamp: Date.now(),
      source: { type: "server" },
      sessionId: opts.sessionId,
      meta: { causedBy: turnId },
      payload: {
        turnId,
        systemPromptHash,
        transport: opts.transport,
        role: opts.role ?? "orchestrator",
        ...(opts.messageCount !== undefined ? { messageCount: opts.messageCount } : {}),
        ...(opts.worldPackId ? { worldPackId: opts.worldPackId } : {}),
        ...(opts.activeActNumber !== undefined ? { activeActNumber: opts.activeActNumber } : {}),
      },
    });
  } catch {
    // EventBus unavailable — training capture is best-effort.
  }

  let emitted = false;
  return {
    turnId,
    finish(details) {
      if (emitted) return;
      emitted = true;
      try {
        getEventBus().publish(stateChannel, {
          id: `chat-turn-finished-${turnId}`,
          type: EventTypes.CHAT_TURN_FINISHED,
          channel: stateChannel,
          timestamp: Date.now(),
          source: { type: "server" },
          sessionId: opts.sessionId,
          meta: { causedBy: turnId },
          payload: {
            turnId,
            transport: opts.transport,
            outcome: details.outcome,
            finishReason: details.finishReason ?? "unknown",
            ...(details.stepCount !== undefined ? { stepCount: details.stepCount } : {}),
            ...(details.stepCap !== undefined ? { stepCap: details.stepCap } : {}),
            ...(details.toolsUsed ? { toolsUsed: details.toolsUsed } : {}),
          },
        });
      } catch {
        // Same best-effort contract as the open.
      }
    },
  };
}
