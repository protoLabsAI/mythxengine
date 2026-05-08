/**
 * Story Page Generator
 *
 * Phase B (#70) of the context-compaction rollout. Generates a
 * narrator-voice summary of the most recent ~N turns of game play,
 * scoped to the current act, and persists it via StoryPageManager.
 *
 * This is the unit the chat route will eventually inject in place of
 * raw transcript history (Phase C / #71). For now, pages accumulate
 * in storage so we can A/B test page content quality across sessions
 * before flipping the injection switch.
 *
 * See docs/context-compaction-architecture.md §3 for the design.
 */

import { getActManager, getSessionManager, getStoryPageManager } from "@/lib/sqlite-tool-context";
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
 * How many of the act's most-recent messages to feed the page
 * generator. The design doc suggests "rolling window every 8 turns" —
 * each turn contributes ~2 messages (user + assistant) plus tool
 * calls, so a window of ~16-20 messages is the right size to capture
 * one page of narrative without dragging in stale beats.
 */
const PAGE_MESSAGE_WINDOW = 20;

/**
 * Should a story page be generated this turn?
 *
 * Returns true when:
 *  - the session is NOT in active combat — combat is high-tool-density
 *    with damage numbers and condition stacks that don't compress well
 *    into prose; we wait for end-combat and let the post-fight turn
 *    page the whole encounter together (design doc §6 question 5)
 *  - the active act has accumulated at least `everyNTurns * 2` messages
 *    since the last page (loose proxy for "N turns"; an exact
 *    turn-counter would require threading turn IDs through act
 *    storage)
 *  - and the active act doesn't already have a pending page
 *
 * Caller is the chat route post-turn handler — fire `generateStoryPage`
 * in the background when this returns true.
 */
export async function shouldGenerateStoryPage(
  sessionId: string,
  everyNTurns = 8
): Promise<boolean> {
  const sessions = getSessionManager();
  const acts = getActManager();
  const pages = getStoryPageManager();

  // Skip while combat is active — see docblock and design doc §6 #5.
  // Combat carries fidelity (specific HP, condition stacks) that gets
  // lost in narrator-voice prose. The fight will get paged once it
  // ends and the next message-save fires the trigger.
  const session = await sessions.get(sessionId);
  if (session?.combat?.active) return false;

  const active = await acts.getActiveAct(sessionId);
  if (!active) return false;

  // ~2 messages per turn (user + assistant). Round down so the trigger
  // fires after `everyNTurns` complete user/assistant exchanges, not
  // mid-stream of a long auto-respond loop.
  const turnsInAct = Math.floor(active.messageCount / 2);
  if (turnsInAct < everyNTurns) return false;

  const existingPages = await pages.listForSession(sessionId);
  const pagesInThisAct = existingPages.filter((p) => p.actNumber === active.actNumber);

  // Skip if a page is already pending (the prior trigger hasn't returned).
  if (pagesInThisAct.some((p) => p.status === "pending")) return false;

  // Fire once per N-turn window. Each completed page covers `everyNTurns`
  // turns; if we already have `floor(turnsInAct / everyNTurns)` complete
  // or pending pages for this act, the next trigger waits for another
  // window.
  //
  // Count only `pending` + `complete` against the quota — never `failed`.
  // Counting `failed` rows would block the retry path: after one failure
  // the act would stay locked at `length >= expectedPages` until the next
  // full N-turn window arrived, which defeats the failPage → retry-next-
  // turn lifecycle in the docblock.
  const activePagesInThisAct = pagesInThisAct.filter(
    (p) => p.status === "pending" || p.status === "complete"
  );
  const expectedPages = Math.floor(turnsInAct / everyNTurns);
  return activePagesInThisAct.length < expectedPages;
}

/**
 * Generate a story page for the most-recent turn window in the active
 * act, persist it, and emit an event so observers can react.
 *
 * Runs asynchronously — call with .catch() for fire-and-forget. On
 * generation failure, the page row is flipped to `failed` so the next
 * turn's trigger can re-fire (subject to `shouldGenerateStoryPage`'s
 * pending-check).
 */
export async function generateStoryPage(sessionId: string, triggerTurnId?: string): Promise<void> {
  const acts = getActManager();
  const pages = getStoryPageManager();

  const active = await acts.getActiveAct(sessionId);
  if (!active) return;

  const messages = active.messages as MessageLike[];
  const recent = messages.slice(-PAGE_MESSAGE_WINDOW);

  const textContent = recent
    .filter((m) => m.role === "assistant" || m.role === "user")
    .map((m) => {
      const parts = m.parts ?? [];
      const texts = parts.filter((p) => p.type === "text" && p.text).map((p) => p.text);
      return `${m.role}: ${texts.join(" ")}`;
    })
    .join("\n");

  if (!textContent.trim()) return;

  // Reserve the page row first so concurrent triggers can't race.
  const page = await pages.createPagePending({
    sessionId,
    actNumber: active.actNumber,
    triggerTurnId,
  });

  try {
    const model = getModel(undefined, "scene-framer");

    const { text: pageJson } = await withSessionSpan(
      "story-page:generate",
      sessionId,
      { "page.number": page.pageNumber, "act.number": page.actNumber },
      () =>
        generateText({
          model,
          system: `You are a narrative summarizer for a tabletop RPG. Given a transcript of recent gameplay, produce a JSON object representing one "page" of the story so far:

- "title": A short evocative title for this page (3-6 words)
- "text": A 3-5 sentence narrator-voice summary of what happened. Write in the same prose register the GM uses — diegetic, present-tense, sensory. NO mechanical numbers (DC, rolls, modifiers). NO meta commentary.
- "keyEvents": 2-5 notable beats (e.g., "Met the innkeeper", "Found the ancient map"). Plain past-tense, character-by-name where relevant.

Respond ONLY with valid JSON, no markdown.`,
          prompt: `Summarize this turn window from the active act:\n\n${textContent.slice(0, 8000)}`,
          maxOutputTokens: 400,
          ...getTelemetryConfig("story-page", {
            sessionId,
            pageNumber: page.pageNumber,
            actNumber: page.actNumber,
          }),
        })
    );

    let title: string | undefined;
    let text = "The story continues…";
    let keyEvents: string[] = [];

    try {
      const parsed = JSON.parse(pageJson);
      title = typeof parsed.title === "string" ? parsed.title : undefined;
      text = typeof parsed.text === "string" ? parsed.text : text;
      keyEvents = Array.isArray(parsed.keyEvents) ? parsed.keyEvents : [];
    } catch {
      text = pageJson.slice(0, 400);
    }

    await pages.completePage(page.id, { title, text, keyEvents });

    try {
      const eventBus = getEventBus();
      eventBus.publish(`session:${sessionId}`, {
        id: `story-page-${page.id}`,
        type: "STORY_PAGE_READY",
        channel: `session:${sessionId}`,
        timestamp: Date.now(),
        source: { type: "server" },
        sessionId,
        payload: { pageNumber: page.pageNumber, actNumber: page.actNumber, title, keyEvents },
      });
    } catch {
      // EventBus may not be available in all contexts
    }
  } catch (err) {
    console.error(`[Story Page] Failed for page ${page.pageNumber}:`, err);
    await pages.failPage(page.id);
  }
}
