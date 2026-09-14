/** Inspect or deliberately clear a durable frame-session recovery hold. */
import { NextResponse } from "next/server";
import { z } from "zod";
import { GameFrameSchema } from "@mythxengine/types";
import { getFrameTurnRequestManager, getSessionManager } from "@/lib/sqlite-tool-context";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const ResolveSchema = z
  .object({
    recoveryId: z.string().min(1),
    frameId: z.string().min(1),
    turn: z.number().int().nonnegative(),
    reviewed: z.literal(true),
  })
  .strict();

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;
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
  const parsed = ResolveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid recovery review" },
      { status: 400, headers: NO_STORE }
    );
  }

  const ledger = getFrameTurnRequestManager();
  const hold = await ledger.inspectSessionRecovery(sessionId);
  if (!hold || hold.operationId !== parsed.data.recoveryId) {
    return NextResponse.json(
      { error: "Recovery state changed", code: "RECOVERY_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  }

  const session = await getSessionManager().get(sessionId);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404, headers: NO_STORE });
  }
  const world = session.worldState as { frameTurn?: unknown; lastFrame?: unknown } | undefined;
  const persisted = GameFrameSchema.safeParse(world?.lastFrame);
  // Before the opening turn commits, /frame projects an ephemeral frame-0 id.
  // The recovery id still identifies the exact hold, while persisted turn 0
  // proves no later frame replaced the state the player reviewed.
  const matchesOpeningState =
    world?.lastFrame == null && (world?.frameTurn ?? 0) === 0 && parsed.data.turn === 0;
  const matchesPersistedFrame =
    persisted.success &&
    persisted.data.id === parsed.data.frameId &&
    persisted.data.turn === parsed.data.turn;
  if (!matchesOpeningState && !matchesPersistedFrame) {
    return NextResponse.json(
      { error: "The current frame changed. Review it again.", code: "FRAME_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  }

  if (!(await ledger.resolveSessionRecovery(sessionId, parsed.data.recoveryId))) {
    return NextResponse.json(
      { error: "Recovery state changed", code: "RECOVERY_CHANGED" },
      { status: 409, headers: NO_STORE }
    );
  }
  return NextResponse.json({ recoveryRequired: false, resolved: true }, { headers: NO_STORE });
}
