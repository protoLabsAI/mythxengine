/** Safe, non-cacheable recovery view of one durable frame-turn request. */
import { NextResponse } from "next/server";
import { GameFrameSchema } from "@mythxengine/types";
import { getFrameTurnRequestManager } from "@/lib/sqlite-tool-context";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string; requestId: string }> }
) {
  const { sessionId, requestId } = await params;
  const inspected = await getFrameTurnRequestManager().inspect(requestId, sessionId);
  if (!inspected) {
    return NextResponse.json(
      { error: "Frame request not found" },
      { status: 404, headers: NO_STORE }
    );
  }

  const { request, queuePosition } = inspected;
  const completedFrame =
    request.status === "completed" ? GameFrameSchema.safeParse(request.frame) : null;
  const outcome =
    request.status === "completed"
      ? "committed"
      : request.status === "cancelled" && request.errorCode === "RECOVERY_REVIEWED"
        ? "reconciled"
        : request.status === "queued" || request.status === "active"
          ? "in_progress"
          : request.effectsMayHaveCommitted
            ? "unknown"
            : "failed";

  return NextResponse.json(
    {
      requestId: request.requestId,
      status: request.status,
      outcome,
      expectedTurn: request.expectedTurn,
      effectsMayHaveCommitted: request.effectsMayHaveCommitted,
      updatedAt: request.updatedAt,
      ...(queuePosition === undefined ? {} : { queuePosition }),
      ...(completedFrame?.success && completedFrame.data.sessionId === sessionId
        ? { frame: completedFrame.data }
        : {}),
    },
    { headers: NO_STORE }
  );
}
