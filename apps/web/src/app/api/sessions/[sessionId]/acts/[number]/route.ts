import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(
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

  if (!act) {
    return Response.json({ error: "Act not found" }, { status: 404 });
  }

  return Response.json({ act });
}
