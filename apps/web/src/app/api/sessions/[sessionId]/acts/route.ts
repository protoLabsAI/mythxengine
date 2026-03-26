import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const manager = getActManager();
  const summaries = await manager.getActSummaries(sessionId);
  return Response.json({ acts: summaries });
}
