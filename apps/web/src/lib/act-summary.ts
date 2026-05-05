/**
 * Act Summary Generator
 *
 * Shared helper for generating narrative summaries of closed acts.
 * Used by both the close endpoint and the summarize retry endpoint.
 */

import { getActManager } from "@/lib/sqlite-tool-context";
import { getModel } from "@/lib/ai-provider";
import { generateText } from "ai";
import { getEventBus } from "@/server/eventBus";
import { getTelemetryConfig } from "@/lib/langfuse";
import { withSessionSpan } from "@mythxengine/agents";

interface MessageLike {
  role?: string;
  parts?: Array<{ type?: string; text?: string }>;
}

/**
 * Generate a narrative summary for a closed act.
 * Runs asynchronously — call with .catch() for fire-and-forget.
 */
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

    const model = getModel(undefined, "scene-framer");
    const { text: summaryJson } = await withSessionSpan(
      "act-summary:generate",
      sessionId,
      { "act.number": actNumber },
      () =>
        generateText({
          model,
          system: `You are a narrative summarizer for a tabletop RPG game. Given a transcript of game play, produce a JSON object with:
- "title": A short evocative title for this act (3-6 words)
- "summary": A 2-3 sentence narrative recap of what happened
- "keyEvents": An array of 2-5 notable events (e.g., "Met the innkeeper", "Defeated the wolves", "Found the ancient map")

Respond ONLY with valid JSON, no markdown.`,
          prompt: `Summarize this game session act:\n\n${textContent.slice(0, 8000)}`,
          maxOutputTokens: 300,
          ...getTelemetryConfig("act-summary", { sessionId, actNumber }),
        })
    );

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
