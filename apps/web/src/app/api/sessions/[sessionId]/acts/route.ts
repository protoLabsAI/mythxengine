import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  try {
    const manager = getActManager();
    const summaries = await manager.getActSummaries(sessionId);
    return Response.json({ acts: summaries });
  } catch (err) {
    console.error("[Acts API] Failed to list acts:", err);
    return Response.json({ error: "Failed to list acts" }, { status: 500 });
  }
}
