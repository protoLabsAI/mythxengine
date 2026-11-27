/** Safe, non-cacheable recovery view of one durable frame-turn request. */
import { NextResponse } from "next/server";
import { FrameTurnResultSchema } from "@/server/frames/turn-result";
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
  // The ledger stores the turn's whole result: its frame and its beats.
  const completed =
    request.status === "completed" ? FrameTurnResultSchema.safeParse(request.frame) : null;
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
      ...(completed?.success && completed.data.frame.sessionId === sessionId
        ? { frame: completed.data.frame, beats: completed.data.beats }
        : {}),
    },
    { headers: NO_STORE }
  );
}
