/**
 * GET/POST /api/sessions/:sessionId/frame/recovery
 *
 * Inspect or deliberately clear a durable frame-session recovery hold.
 *
 * The caller must hold this session's identity cookie (`requireSession`):
 * a no-store 401 otherwise, before the body is read or the recovery hold
 * is inspected or resolved.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { getFrameTurnRequestManager } from "@/lib/sqlite-tool-context";
import { requireSession } from "@/lib/session-auth";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const ResolveSchema = z
  .object({
    recoveryId: z.string().min(1),
    frameId: z.string().min(1),
    turn: z.number().int().nonnegative(),
    reviewToken: z.string().min(1),
    reviewed: z.literal(true),
  })
  .strict();

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
  const auth = await requireSession(request, sessionId);
  if ("response" in auth) {
    auth.response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    return auth.response;
  }
  const hold = await getFrameTurnRequestManager().inspectSessionRecovery(sessionId);
  return NextResponse.json(
    hold
      ? {
          recoveryRequired: true,
          recoveryId: hold.operationId,
          operationType: hold.operationType,
          effectsMayHaveCommitted: hold.effectsMayHaveCommitted,
        }
      : { recoveryRequired: false },
    { headers: NO_STORE }
  );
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

  const parsed = ResolveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid recovery review" },
      { status: 400, headers: NO_STORE }
    );
  }

  const result = await getFrameTurnRequestManager().resolveSessionRecovery({
    sessionId,
    ...parsed.data,
  });
  if (result === "session_not_found") {
    return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
  }
  if (result === "frame_changed" || result === "session_changed") {
    return NextResponse.json(
      { error: "The current frame changed. Review it again.", code: "FRAME_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  }
  if (result !== "resolved") {
    return NextResponse.json(
      { error: "Recovery state changed", code: "RECOVERY_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  }
  return NextResponse.json({ recoveryRequired: false, resolved: true }, { headers: NO_STORE });
}
