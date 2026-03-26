import { getActManager } from "@/lib/sqlite-tool-context";
import { getAnthropicModel } from "@/lib/ai-provider";
import { generateText } from "ai";
import { getEventBus } from "@/server/eventBus";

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
  generateActSummary(sessionId, closed.actNumber, closingMessages).catch((err) =>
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

// ─── Background Summary Generation ──────────────────────────────────────────

interface MessageLike {
  role?: string;
  parts?: Array<{ type?: string; text?: string }>;
}

export async function generateActSummary(
  sessionId: string,
  actNumber: number,
  messages: unknown[]
): Promise<void> {
  const manager = getActManager();

  try {
    const textContent = (messages as MessageLike[])
      .filter((m) => m.role === "assistant" || m.role === "user")
      .map((m) => {
        const parts = m.parts ?? [];
        const texts = parts.filter((p) => p.type === "text" && p.text).map((p) => p.text);
        return `${m.role}: ${texts.join(" ")}`;
      })
      .join("\n");

    if (!textContent.trim()) {
      await manager.updateActSummary(actNumber, sessionId, {
        summary: "A brief scene.",
        summaryStatus: "complete",
      });
      return;
    }

    const model = getAnthropicModel();
    const { text: summaryJson } = await generateText({
      model,
      system: `You are a narrative summarizer for a tabletop RPG game. Given a transcript of game play, produce a JSON object with:
- "title": A short evocative title for this act (3-6 words)
- "summary": A 2-3 sentence narrative recap of what happened
- "keyEvents": An array of 2-5 notable events (e.g., "Met the innkeeper", "Defeated the wolves", "Found the ancient map")

Respond ONLY with valid JSON, no markdown.`,
      prompt: `Summarize this game session act:\n\n${textContent.slice(0, 8000)}`,
      maxOutputTokens: 300,
    });

    let title: string | undefined;
    let summary = "The story continues...";
    let keyEvents: string[] = [];

    try {
      const parsed = JSON.parse(summaryJson);
      title = parsed.title;
      summary = parsed.summary ?? summary;
      keyEvents = parsed.keyEvents ?? [];
    } catch {
      summary = summaryJson.slice(0, 200);
    }

    await manager.updateActSummary(actNumber, sessionId, {
      title,
      summary,
      keyEvents,
      summaryStatus: "complete",
    });

    // Emit event for real-time client update
    try {
      const eventBus = getEventBus();
      eventBus.publish(`session:${sessionId}`, {
        id: `act-summary-${Date.now()}`,
        type: "ACT_SUMMARY_READY",
        channel: `session:${sessionId}`,
        timestamp: Date.now(),
        source: { type: "server" },
        sessionId,
        payload: { actNumber, title, summary, keyEvents },
      });
    } catch {
      // EventBus may not be available in all contexts
    }
  } catch (err) {
    console.error(`[Act Summary] Failed for act ${actNumber}:`, err);
    await manager.updateActSummary(actNumber, sessionId, {
      summaryStatus: "failed",
    });
  }
}
