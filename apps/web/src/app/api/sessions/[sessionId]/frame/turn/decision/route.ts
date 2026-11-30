/**
 * POST /api/sessions/:sessionId/frame/turn/decision
 *
 * Answers a turn paused at DECIDE (#863 Phase 1, S3b) and commits it.
 * Body: { requestId, decisionId, choice } with choice "push" | "resist" |
 * "accept" | "roll" | "rethink". A push runs push_roll and a resist runs
 * resist_consequence as host tool calls (seeded dice); accept runs no tool.
 * Then the paused turn narrates and commits as one turn, clearing
 * worldState.pendingTurn (server/frames/decision.ts → resumePendingTurn).
 * "roll" answers a STAKES pause (#577 S4): the held roll_test/attack runs,
 * then the turn continues — RESOLVE applies the roll, NARRATE, commit — via
 * continuePendingTurn, which may pause again at DECIDE. "rethink" also
 * answers a STAKES pause: no tool runs, the held roll never runs, nothing is
 * spent and no turn commits — pendingTurn is dropped and the response is
 * `{ rethink: true, frame, requestId }`, frame being the pre-turn projection.
 *
 * Admission is the turn route's: the durable request ledger (idempotent on
 * requestId — a completed request replays its result) and its session lock,
 * plus the in-process frame mutation guard. 400 malformed body, 404 unknown
 * session, 409 when nothing is paused, the decision id is not the one the
 * turn waits on (unknown or already answered), the choice does not answer
 * the offer, or the decision's tool refuses — all before anything changes.
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * a no-store 401 otherwise, before the body is read, a ledger request is
 * registered or the session is looked up.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { FrameTurnLedgerError } from "@mythxengine/storage";
import { classifyProviderFailure } from "@mythxengine/agents/provider-failures";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { runFrameDecision } from "@/server/frames/decision";
import {
  FrameDecisionResultSchema,
  type FrameDecisionResult,
  type FrameRethinkResult,
  type FrameTurnResult,
} from "@/server/frames/turn-result";
import { scheduleFrameMemory } from "@/server/frames/schedule-memory";
import { getFrameTurnRequestManager, getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";
import {
  assertFrameDecision,
  FRAME_DECISION_CHOICES,
  FrameRequestError,
  withFrameMutation,
} from "@/server/frames/admission";
import {
  createLedgerToolExecutor,
  operationHash,
  waitForQueue,
} from "@/server/frames/request-ledger";
import { getEventBus, createEvent } from "@/server/eventBus";
import {
  FrameStreamEventTypes,
  frameChatChannel,
  type FrameTurnQueuedPayload,
} from "@/server/frames/stream-events";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

const BodySchema = z
  .object({
    requestId: z.string().uuid(),
    decisionId: z.string().min(1),
    choice: z.enum(FRAME_DECISION_CHOICES),
  })
  .strict();

class FrameDecisionRecoveryRequiredError extends Error {
  constructor(public readonly cause: unknown) {
    super(
      "The decision stopped after execution began. Review the current frame before trying again."
    );
    this.name = "FrameDecisionRecoveryRequiredError";
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const auth = await requireSession(request, sessionId);
  if ("response" in auth) {
    auth.response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    return auth.response;
  }

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request body", details: parsed.error.format() },
      { status: 400, headers: NO_STORE }
    );
  }

  const ledger = getFrameTurnRequestManager();
  const { requestId, decisionId, choice } = parsed.data;
  const inputHash = operationHash({ sessionId, decisionId, choice });
  const ownerToken = randomUUID();

  try {
    const initialSession = await getSessionManager().get(sessionId);
    if (!initialSession) {
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }

    // A retry of a known request goes straight to the ledger, which replays
    // it (or refuses a different body under the same id). A new request must
    // answer the turn paused right now: refuse it before it takes a ledger row.
    const known = await ledger.get(requestId);
    const expectedTurn =
      known?.expectedTurn ?? assertFrameDecision(initialSession, decisionId, choice).turn;

    const registration = await ledger.register({
      requestId,
      sessionId,
      inputHash,
      expectedTurn,
      ownerToken,
    });
    if (registration.kind === "duplicate") {
      const previous = registration.request;
      const replay =
        previous.status === "completed"
          ? FrameDecisionResultSchema.safeParse(previous.frame)
          : null;
      if (replay?.success) {
        const result = replay.data;
        // A rethink committed no turn: it replays as the pre-turn frame.
        if ("rethink" in result) {
          return NextResponse.json(
            { rethink: true, frame: result.frame, requestId, replayed: true },
            { headers: { ...NO_STORE, "x-frame-request-replayed": "true" } }
          );
        }
        const { frame, beats } = result;
        return NextResponse.json(
          { frame, beats, requestId, replayed: true },
          { headers: { ...NO_STORE, "x-frame-request-replayed": "true" } }
        );
      }
      const recoveryRequired =
        previous.status === "recovery_required" ||
        previous.errorCode === "SESSION_RECOVERY_REQUIRED";
      return NextResponse.json(
        {
          error:
            previous.errorMessage ??
            (previous.status === "queued"
              ? "This decision is already queued."
              : "This decision is already in progress."),
          code: recoveryRequired
            ? "SESSION_RECOVERY_REQUIRED"
            : `FRAME_REQUEST_${previous.status.toUpperCase()}`,
          requestId,
          recoveryRequired,
        },
        { status: 409, headers: NO_STORE }
      );
    }

    let active = false;
    let executionBegan = false;
    let lastPosition = 0;
    try {
      decisionAttempt: while (true) {
        while (!active) {
          if (request.signal.aborted) {
            await ledger.settle(requestId, ownerToken, "cancelled", {
              code: "REQUEST_ABORTED",
              message: "The player left before this decision started.",
              effectsMayHaveCommitted: false,
            });
            return NextResponse.json(
              { error: "Frame decision cancelled", code: "FRAME_CANCELLED" },
              { status: 499, headers: NO_STORE }
            );
          }
          const claim = await ledger.tryClaim(requestId, ownerToken);
          if (claim.kind === "queued") {
            if (claim.position !== lastPosition) {
              lastPosition = claim.position;
              const channel = frameChatChannel(sessionId);
              const payload: FrameTurnQueuedPayload = { requestId, position: claim.position };
              try {
                getEventBus().publish(
                  channel,
                  createEvent(
                    FrameStreamEventTypes.TURN_QUEUED,
                    channel,
                    payload,
                    { type: "server" },
                    sessionId
                  )
                );
              } catch (error) {
                console.warn(
                  `[frame-decision] could not publish queue position for ${requestId}:`,
                  error
                );
              }
            }
            await waitForQueue(request.signal);
            continue;
          }
          active = true;
        }

        const leaseAbort = new AbortController();
        const decisionSignal = AbortSignal.any([request.signal, leaseAbort.signal]);
        const heartbeat = setInterval(() => {
          void ledger
            .heartbeat(requestId, ownerToken)
            .then((held) => {
              if (!held) leaseAbort.abort(new DOMException("Frame lease lost", "AbortError"));
            })
            .catch((error) => leaseAbort.abort(error));
        }, 15_000);
        heartbeat.unref?.();
        try {
          let result: FrameDecisionResult;
          try {
            result = await withFrameMutation(sessionId, () =>
              runFrameDecision(
                sessionId,
                { decisionId, choice },
                {
                  signal: decisionSignal,
                  requestId,
                  executeTool: createLedgerToolExecutor(ledger, requestId, ownerToken),
                  writeFence: { sessionId, operationId: requestId, ownerToken },
                  onExecutionStart: () => {
                    executionBegan = true;
                  },
                }
              )
            );
          } catch (error) {
            if (
              !executionBegan &&
              error instanceof FrameRequestError &&
              error.code === "FRAME_BUSY"
            ) {
              await ledger.releaseToQueue(requestId, ownerToken);
              active = false;
              await waitForQueue(request.signal);
              continue decisionAttempt;
            }
            // A refused tool call discarded its effects (guarded dispatch
            // drops the session snapshot): nothing committed, the turn is
            // still paused, and the player can answer it another way.
            if (error instanceof FrameRequestError && error.code === "FRAME_DECISION_REFUSED") {
              executionBegan = false;
            }
            throw error;
          }

          if ("rethink" in result) {
            // No turn committed: nothing new for frame memory to read.
            await ledger.complete(requestId, ownerToken, {
              rethink: true,
              frame: result.frame,
            } satisfies FrameRethinkResult);
            return NextResponse.json(
              { rethink: true, frame: result.frame, requestId },
              { headers: NO_STORE }
            );
          }
          const { frame, beats } = result;
          await ledger.complete(requestId, ownerToken, { frame, beats } satisfies FrameTurnResult);
          scheduleFrameMemory(sessionId);
          return NextResponse.json({ frame, beats, requestId }, { headers: NO_STORE });
        } finally {
          clearInterval(heartbeat);
        }
      }
    } catch (error) {
      const aborted =
        request.signal.aborted || (error instanceof Error && error.name === "AbortError");
      await ledger.settle(
        requestId,
        ownerToken,
        executionBegan ? "recovery_required" : aborted ? "cancelled" : "failed",
        {
          code: aborted ? "REQUEST_ABORTED" : "DECISION_FAILED",
          message: executionBegan
            ? "The decision stopped after execution began. Review the current frame before trying again."
            : aborted
              ? "The player left before this decision started."
              : error instanceof FrameRequestError
                ? error.message
                : "The decision failed before execution began.",
          effectsMayHaveCommitted: executionBegan,
        }
      );
      if (executionBegan) throw new FrameDecisionRecoveryRequiredError(error);
      throw error;
    }
  } catch (err) {
    if (err instanceof FrameTurnLedgerError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          recoveryRequired: err.code === "SESSION_RECOVERY_REQUIRED",
        },
        { status: err.code === "QUEUE_FULL" ? 429 : 409, headers: NO_STORE }
      );
    }
    if (err instanceof FrameRequestError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status, headers: NO_STORE }
      );
    }
    if (err instanceof FrameDecisionRecoveryRequiredError) {
      const causeMessage = err.cause instanceof Error ? err.cause.message : String(err.cause);
      const failure = classifyProviderFailure(err.cause);
      console.error(
        `[/api/sessions/${sessionId}/frame/turn/decision] recovery required:`,
        err.cause
      );
      return NextResponse.json(
        {
          error: err.message,
          code: "FRAME_RECOVERY_REQUIRED",
          requestId,
          recoveryRequired: true,
          providerFailure: failure,
        },
        { status: isCredentialResolutionError(causeMessage) ? 503 : 500, headers: NO_STORE }
      );
    }
    if (request.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      return NextResponse.json(
        { error: "Frame decision cancelled", code: "FRAME_CANCELLED" },
        { status: 499, headers: NO_STORE }
      );
    }
    console.error(`[/api/sessions/${sessionId}/frame/turn/decision] decision failed:`, err);
    return NextResponse.json(
      { error: "Frame decision failed" },
      { status: 500, headers: NO_STORE }
    );
  }
}
