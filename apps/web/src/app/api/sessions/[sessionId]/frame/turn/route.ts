/**
 * POST /api/sessions/:sessionId/frame/turn
 *
 * Runs one GM turn (player intent in, next GameFrame out) — the
 * interactive half of the frame loop. Body: { requestId, text | opening,
 * expectedTurn, stakesConfirm?, actionId? } — exactly one of `text` (the
 * player's intent) or `opening: true` (the server-driven opening turn, 409
 * FRAME_ALREADY_OPENED unless the session is at turn 0 with no narration;
 * it takes no `actionId`). `stakesConfirm` is the player's stakes-confirm
 * policy (default "desperate"); `actionId` names the suggested action the
 * player clicked, if any. The input counts as staked — and never pauses at
 * STAKES — only when that id names an action in the stored last frame whose
 * stakes carry a position; an unknown or stale id is unstaked.
 * 404 unknown session, 503 when no LLM credential is configured.
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * a no-store 401 otherwise, before the body is read, a ledger request is
 * registered or the session is looked up.
 *
 * Once the turn has committed its frame, the route schedules a
 * frame-memory pass for after the response (server/frames/schedule-memory.ts
 * → memory.ts): windows the new frame sealed become story pages, at most
 * once each.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { GameFrameSchema, type SessionState } from "@mythxengine/types";
import { randomUUID } from "node:crypto";
import { FrameTurnLedgerError } from "@mythxengine/storage";
import {
  classifyProviderFailure,
  type ProviderFailure,
} from "@mythxengine/agents/provider-failures";
import { isCredentialResolutionError } from "@/server/llm/credential-error";
import { runFrameTurn, type FrameTurnInput } from "@/server/frames/executor";
import { FrameTurnResultSchema, type FrameTurnResult } from "@/server/frames/turn-result";
import { scheduleFrameMemory } from "@/server/frames/schedule-memory";
import { getFrameTurnRequestManager, getSessionManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";
import {
  assertFrameTurn,
  assertOpeningTurn,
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
    text: z.string().trim().min(1, "text is required").optional(),
    opening: z.literal(true).optional(),
    expectedTurn: z.number().int().nonnegative(),
    stakesConfirm: z.enum(["always", "desperate", "off"]).default("desperate"),
    actionId: z.string().min(1).optional(),
  })
  .strict()
  .refine((body) => (body.text === undefined) !== (body.opening === undefined), {
    message: "exactly one of text or opening is required",
    path: ["text"],
  })
  .refine((body) => body.opening === undefined || body.actionId === undefined, {
    message: "the opening turn takes no actionId",
    path: ["actionId"],
  });

// GameFrameSchema carries a refinement, so `.pick` is unavailable; build
// the one-field view from its shape instead.
const LastFrameActionsSchema = z.object({ actions: GameFrameSchema.shape.actions });

/**
 * Whether `actionId` names a suggested action in the session's stored last
 * frame that shows stakes (a position). The client's claim is never trusted
 * on its own: an unknown, stale or stakeless id is unstaked, so a forged
 * chip cannot skip the stakes gate.
 */
function isStakedAction(session: SessionState | null, actionId: string | undefined): boolean {
  if (actionId === undefined || !session) return false;
  const world = session.worldState as { lastFrame?: unknown } | null | undefined;
  const parsed = LastFrameActionsSchema.safeParse(world?.lastFrame);
  if (!parsed.success) return false;
  const action = parsed.data.actions.find((candidate) => candidate.id === actionId);
  return action?.stakes?.position !== undefined;
}

class FrameTurnRecoveryRequiredError extends Error {
  constructor(public readonly cause: unknown) {
    super("The turn stopped after execution began. Review the current frame before trying again.");
    this.name = "FrameTurnRecoveryRequiredError";
  }
}

/**
 * A turn that stopped on a missing model credential before any tool call was
 * recorded. It settled as a plain failure (nothing to review), so the route
 * answers with the provider-failure response rather than a recovery hold.
 */
class FrameTurnCredentialFailureError extends Error {
  constructor(public readonly cause: unknown) {
    super("The GM needs a working connection before this turn can run.");
    this.name = "FrameTurnCredentialFailureError";
  }
}

/**
 * Whether the error is a missing/invalid model credential: the provider
 * classifier's `auth-required` (AI_LoadAPIKeyError, a 401/403 from the
 * provider, a host auth probe), or the resolver's own "no credential"
 * error, which is a plain Error the classifier cannot name.
 */
function isCredentialFailure(error: unknown): boolean {
  if (classifyProviderFailure(error).diagnostic === "auth-required") return true;
  return error instanceof Error && isCredentialResolutionError(error.message);
}

/** When the session's onSessionStart lifecycle hook committed, if it has. */
function sessionStartCompletedAt(session: SessionState | null): string | undefined {
  const world = session?.worldState as
    | { lifecycle?: { onSessionStart?: { completedAt?: unknown } } }
    | null
    | undefined;
  const completedAt = world?.lifecycle?.onSessionStart?.completedAt;
  return typeof completedAt === "string" ? completedAt : undefined;
}

/**
 * Whether a turn whose execution began can be settled as a plain failure:
 * a credential failure that committed nothing. Engine effects go through
 * the tool ledger, so the request must have recorded no tool call. The one
 * write a turn makes outside the ledger that a retry cannot redo is the
 * onSessionStart hook (its lifecycle flag skips it next time, losing the
 * opening framing and art), so that flag must read as it did before the
 * turn ran. A failed read keeps the recovery hold.
 */
async function failedBeforeAnyEffect(
  ledger: { countToolCalls(requestId: string): Promise<number> },
  requestId: string,
  sessionId: string,
  sessionStartBefore: string | undefined,
  error: unknown
): Promise<boolean> {
  if (!isCredentialFailure(error)) return false;
  try {
    if ((await ledger.countToolCalls(requestId)) !== 0) return false;
    const after = await getSessionManager().get(sessionId);
    return after !== null && sessionStartCompletedAt(after) === sessionStartBefore;
  } catch (readError) {
    console.warn(`[frame-turn] could not confirm ${requestId} committed nothing:`, readError);
    return false;
  }
}

function publicProviderMessage(failure: ProviderFailure): string {
  switch (failure.kind) {
    case "auth":
      return "The GM needs a working connection. Review Settings, then try again.";
    case "network":
      return "The GM could not reach the selected provider. Check the connection, then try again.";
    case "model":
    case "version":
    case "capability":
      return "The selected GM model cannot run this turn. Review Settings, then try again.";
    case "confirmed-quota":
      return "The selected GM connection has no confirmed capacity remaining.";
    case "cancel":
      return "The GM turn was cancelled.";
    default:
      return "The GM service could not complete this turn.";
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
  const { requestId, text, opening, expectedTurn, stakesConfirm, actionId } = parsed.data;
  const turnInput: FrameTurnInput = text !== undefined ? { text } : { opening: true };
  // The policy and the clicked action are part of the operation: the same
  // requestId with either changed is a different turn, refused as a conflict.
  const inputHash = operationHash({
    sessionId,
    text: text ?? null,
    opening: opening ?? false,
    expectedTurn,
    stakesConfirm,
    actionId: actionId ?? null,
  });
  const ownerToken = randomUUID();

  try {
    // The FK gives the ledger referential integrity, but surface the HTTP 404
    // rather than a SQLite constraint error.
    const initialSession = await getSessionManager().get(sessionId);
    if (!initialSession) {
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }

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
        previous.status === "completed" ? FrameTurnResultSchema.safeParse(previous.frame) : null;
      if (replay?.success) {
        const { frame, beats } = replay.data;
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
              ? "This frame turn is already queued."
              : "This frame turn is already in progress."),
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
    // The onSessionStart flag as the turn found it (see failedBeforeAnyEffect).
    let sessionStartBefore: string | undefined;
    let lastPosition = 0;
    try {
      turnAttempt: while (true) {
        while (!active) {
          if (request.signal.aborted) {
            await ledger.settle(requestId, ownerToken, "cancelled", {
              code: "REQUEST_ABORTED",
              message: "The player left before this turn started.",
              effectsMayHaveCommitted: false,
            });
            return NextResponse.json(
              { error: "Frame turn cancelled", code: "FRAME_CANCELLED" },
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
                  `[frame-turn] could not publish queue position for ${requestId}:`,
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
        const turnSignal = AbortSignal.any([request.signal, leaseAbort.signal]);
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
          let result;
          try {
            result = await withFrameMutation(sessionId, async () => {
              const session = await getSessionManager().get(sessionId);
              assertFrameTurn(session, expectedTurn);
              // assertFrameTurn has refused a missing session.
              if (turnInput.opening && session) assertOpeningTurn(session);
              // Resolved against the frame the turn runs on, read under the
              // mutation lock: the last frame the player could have clicked.
              const staked = isStakedAction(session, actionId);
              sessionStartBefore = sessionStartCompletedAt(session);
              executionBegan = true;
              return runFrameTurn(sessionId, turnInput, {
                signal: turnSignal,
                requestId,
                executeTool: createLedgerToolExecutor(ledger, requestId, ownerToken),
                writeFence: { sessionId, operationId: requestId, ownerToken },
                // Pause at DECIDE: a push/resist offer ends the turn on a
                // decision beat that POST /frame/turn/decision resumes.
                pauseForDecisions: true,
                // Pause at STAKES (#577 S4): an unstaked roll the policy
                // matches waits for "Roll or Rethink?"; a staked chip never.
                stakesConfirm,
                staked,
              });
            });
          } catch (error) {
            if (
              !executionBegan &&
              error instanceof FrameRequestError &&
              error.code === "FRAME_BUSY"
            ) {
              await ledger.releaseToQueue(requestId, ownerToken);
              active = false;
              await waitForQueue(request.signal);
              continue turnAttempt;
            }
            throw error;
          }

          const { frame, beats } = result;
          // The ledger keeps the whole result so a replay returns the beats too.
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
      if (
        executionBegan &&
        !aborted &&
        (await failedBeforeAnyEffect(ledger, requestId, sessionId, sessionStartBefore, error))
      ) {
        await ledger.settle(requestId, ownerToken, "failed", {
          code: "TURN_FAILED",
          message: "The GM needs a working connection. No part of this turn ran.",
          effectsMayHaveCommitted: false,
        });
        throw new FrameTurnCredentialFailureError(error);
      }
      await ledger.settle(
        requestId,
        ownerToken,
        executionBegan ? "recovery_required" : aborted ? "cancelled" : "failed",
        {
          code: aborted ? "REQUEST_ABORTED" : "TURN_FAILED",
          message: executionBegan
            ? "The turn stopped after execution began. Review the current frame before trying again."
            : aborted
              ? "The player left before this turn started."
              : "The frame turn failed before execution began.",
          effectsMayHaveCommitted: executionBegan,
        }
      );
      if (executionBegan) throw new FrameTurnRecoveryRequiredError(error);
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
    if (err instanceof FrameTurnCredentialFailureError) {
      console.error(`[/api/sessions/${sessionId}/frame/turn] credential unavailable:`, err.cause);
      // The resolver's own "no credential" error is a plain Error the
      // classifier cannot name; it is still a known missing credential.
      const classified = classifyProviderFailure(err.cause);
      const failure: ProviderFailure =
        classified.diagnostic === "auth-required"
          ? classified
          : { kind: "auth", diagnostic: "auth-required" };
      return NextResponse.json(
        { error: publicProviderMessage(failure), requestId, providerFailure: failure },
        { status: 503, headers: NO_STORE }
      );
    }
    if (err instanceof FrameTurnRecoveryRequiredError) {
      const causeMessage = err.cause instanceof Error ? err.cause.message : String(err.cause);
      const failure = classifyProviderFailure(err.cause);
      console.error(`[/api/sessions/${sessionId}/frame/turn] recovery required:`, err.cause);
      return NextResponse.json(
        {
          error: publicProviderMessage(failure),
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
        { error: "Frame turn cancelled", code: "FRAME_CANCELLED" },
        { status: 499, headers: NO_STORE }
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith("Session not found")) {
      return NextResponse.json({ error: message }, { status: 404, headers: NO_STORE });
    }
    if (isCredentialResolutionError(message)) {
      console.error(`[/api/sessions/${sessionId}/frame/turn] credential unavailable:`, err);
      const failure = classifyProviderFailure(err);
      return NextResponse.json(
        { error: publicProviderMessage(failure), providerFailure: failure },
        { status: 503, headers: NO_STORE }
      );
    }
    console.error(`[/api/sessions/${sessionId}/frame/turn] turn failed:`, err);
    return NextResponse.json({ error: "Frame turn failed" }, { status: 500, headers: NO_STORE });
  }
}
