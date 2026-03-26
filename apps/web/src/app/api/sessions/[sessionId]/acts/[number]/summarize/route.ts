import { getActManager } from "@/lib/sqlite-tool-context";
import { generateActSummary } from "@/lib/act-summary";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string; number: string }> }
) {
  const { sessionId, number: numStr } = await params;
  const actNumber = parseInt(numStr, 10);

  if (isNaN(actNumber) || actNumber < 1) {
    return Response.json({ error: "Invalid act number" }, { status: 400 });
  }

  const manager = getActManager();
  const act = await manager.getAct(sessionId, actNumber);

  if (!act || act.status !== "closed") {
    return Response.json({ error: "Act not found or not closed" }, { status: 404 });
  }

  await manager.updateActSummary(actNumber, sessionId, { summaryStatus: "pending" });

  // Trigger background summary generation
  generateActSummary(sessionId, actNumber, act.messages).catch((err: unknown) =>
    console.error("[Act Summary Retry] Background error:", err)
  );

  return Response.json({ summaryStatus: "pending" });
}
