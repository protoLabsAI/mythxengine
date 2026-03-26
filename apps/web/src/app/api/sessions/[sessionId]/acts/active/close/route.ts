import { getActManager } from "@/lib/sqlite-tool-context";
import { generateActSummary } from "@/lib/act-summary";

export async function POST(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;

  let messages: unknown;
  let splitIndex: unknown;
  try {
    const body = await req.json();
    messages = body.messages;
    splitIndex = body.splitIndex;
  } catch {
    return Response.json({ error: "Malformed JSON" }, { status: 400 });
  }

  if (!Array.isArray(messages)) {
    return Response.json({ error: "messages array required" }, { status: 400 });
  }

  const manager = getActManager();
  const active = await manager.getActiveAct(sessionId);

  if (!active) {
    return Response.json({ error: "No active act" }, { status: 404 });
  }

  // Split messages
  const idx = typeof splitIndex === "number" && splitIndex > 0 ? splitIndex : messages.length;
  const closingMessages = messages.slice(0, idx);
  const newActMessages = messages.slice(idx);

  // Save closing act's final messages
  await manager.saveActiveMessages(sessionId, closingMessages);

  // Close act and open next
  const { closed, opened } = await manager.closeAct(sessionId, {
    summary: "",
  });

  // Save new act's initial messages if any
  if (newActMessages.length > 0) {
    await manager.saveActiveMessages(sessionId, newActMessages);
  }

  // Background summary generation
  generateActSummary(sessionId, closed.actNumber, closingMessages).catch((err: unknown) =>
    console.error("[Act Summary] Background error:", err)
  );

  return Response.json({
    closedAct: {
      id: closed.id,
      actNumber: closed.actNumber,
      title: closed.title,
      summary: closed.summary,
      summaryStatus: "pending",
      keyEvents: closed.keyEvents,
      messageCount: closingMessages.length,
      status: "closed",
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
    },
    newActNumber: opened.actNumber,
  });
}
