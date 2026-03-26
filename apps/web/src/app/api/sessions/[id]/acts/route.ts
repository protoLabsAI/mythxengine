import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const manager = getActManager();
  const summaries = await manager.getActSummaries(sessionId);
  return Response.json({ acts: summaries });
}
