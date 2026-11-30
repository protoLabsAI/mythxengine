/**
 * POST /api/sessions/:sessionId/frame/push
 *
 * The push interrupt — spends the world's push cost for its bonus dice
 * on the current frame's resolution and returns the upgraded GameFrame. Deterministic (no
 * LLM): runs the push_roll shared tool against the persisted roll.
 * Body: { frameId: string }, identifying the displayed frame.
 * 404 unknown session; 409 when the resolution can't be pushed
 * (no resolution, already pushed, no margin/actor).
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * a no-store 401 otherwise, before the body is read, the durable lease is
 * taken or the session is looked up.
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { FrameTurnLedgerError } from "@mythxengine/storage";
import { FramePushError, runFramePush } from "@/server/frames/push";
import { FrameRequestError, withFrameMutation } from "@/server/frames/admission";
import {
  createSqliteToolContext,
  getFrameTurnRequestManager,
  getSessionManager,
} from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const BodySchema = z.object({ frameId: z.string().min(1) }).strict();

class FramePushRecoveryRequiredError extends Error {
  constructor(public readonly cause: unknown) {
    super("The push stopped after execution began. Review the current frame before continuing.");
    this.name = "FramePushRecoveryRequiredError";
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
    return NextResponse.json({ error: "Invalid request body" }, { status: 400, headers: NO_STORE });
  }

  try {
    if (!(await getSessionManager().get(sessionId))) {
      return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
    }
    const ledger = getFrameTurnRequestManager();
    const operationId = `push:${randomUUID()}`;
    const ownerToken = randomUUID();
    if (
      !(await ledger.tryAcquireSessionLock({
        sessionId,
        operationId,
        ownerToken,
        operationType: "push",
      }))
    ) {
      throw new FrameRequestError("A frame action is already in progress.", 409, "FRAME_BUSY");
    }
    let executionBegan = false;
    const heartbeat = setInterval(() => {
      void ledger
        .heartbeatSessionLock(operationId, ownerToken)
        .catch((error) =>
          console.error(`[frame-push] heartbeat failed for ${operationId}:`, error)
        );
    }, 15_000);
    heartbeat.unref?.();
    try {
      const frame = await withFrameMutation(sessionId, () =>
        runFramePush(
          sessionId,
          parsed.data.frameId,
          {
            ...createSqliteToolContext({
              writeFence: { sessionId, operationId, ownerToken },
            }),
            sessionId,
          },
          { onExecutionStart: () => (executionBegan = true) }
        )
      );
      if (!(await ledger.releaseSessionLock(operationId, ownerToken))) {
        throw new Error("The push lost its durable lease before completion.");
      }
      return NextResponse.json({ frame }, { headers: NO_STORE });
    } catch (error) {
      if (executionBegan) {
        await ledger.requireSessionRecovery({
          sessionId,
          operationId,
          ownerToken,
          code: "PUSH_OUTCOME_UNCERTAIN",
          message: "The push may have committed before it stopped. Review state before continuing.",
        });
        throw new FramePushRecoveryRequiredError(error);
      }
      await ledger.releaseSessionLock(operationId, ownerToken);
      throw error;
    } finally {
      clearInterval(heartbeat);
    }
  } catch (err) {
    if (err instanceof FrameTurnLedgerError) {
      return NextResponse.json(
        { error: err.message, code: err.code, recoveryRequired: true },
        { status: 409, headers: NO_STORE }
      );
    }
    if (err instanceof FramePushRecoveryRequiredError) {
      console.error(`[/api/sessions/${sessionId}/frame/push] recovery required:`, err.cause);
      return NextResponse.json(
        { error: err.message, code: "FRAME_RECOVERY_REQUIRED", recoveryRequired: true },
        { status: 500, headers: NO_STORE }
      );
    }
    if (err instanceof FrameRequestError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        {
          status: err.status,
          headers: NO_STORE,
        }
      );
    }
    if (err instanceof FramePushError) {
      return NextResponse.json({ error: err.message }, { status: err.status, headers: NO_STORE });
    }
    // The full error goes to the server log only; the body is a fixed
    // message so internal details never reach the client (#1377).
    console.error(`[/api/sessions/${sessionId}/frame/push] push failed:`, err);
    return NextResponse.json({ error: "Frame push failed" }, { status: 500, headers: NO_STORE });
  }
}
