import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const manager = getActManager();
  const act = await manager.getOrCreateActiveAct(sessionId);
  return Response.json({ act });
}

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;

  let messages: unknown;
  try {
    const body = await req.json();
    messages = body.messages;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!Array.isArray(messages)) {
    return Response.json({ error: "messages array required" }, { status: 400 });
  }

  const manager = getActManager();
  await manager.getOrCreateActiveAct(sessionId);
  await manager.saveActiveMessages(sessionId, messages);
  return Response.json({ ok: true });
}
