/**
 * Story pages — the one summarizer both play paths page through.
 *
 * Phase B (#70) of the context-compaction rollout, and since #710 the
 * long-term half of frame memory as well. A page is a narrator-voice
 * summary of a window of play — title, a few sentences, labelled key
 * events — and complete pages render into the GM prompt's "Story so
 * far" slab via `buildGMTurnPromptInputs`.
 *
 * Two triggers feed it:
 *  - chat play: `shouldGenerateStoryPage` / `generateStoryPage` page the
 *    active act's messages every N turns, fired from the acts/active
 *    route after each message save;
 *  - frame play: `server/frames/memory.ts` pages sealed windows of
 *    committed frames after each frame turn commits.
 *
 * Both go through `summarizeStoryPage`, so a page reads the same
 * whichever surface produced it.
 *
 * See docs/context-compaction-architecture.md §3 for the design and
 * docs/dev/frame-memory.md for the frame half.
 */

import type { StoryPage } from "@mythxengine/storage";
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

/** Most transcript characters one page is summarized from. */
export const STORY_PAGE_TRANSCRIPT_CHARS = 8000;

/**
 * A pending row older than this is treated as crashed: the chat cadence
 * stops waiting on it and frame memory reclaims it. Five minutes is well
 * beyond a normal summarizer call and short enough that a stuck row
 * stalls paging for one window at most.
 */
export const STORY_PAGE_STALE_MS = 5 * 60 * 1000;

/**
 * Hard ceiling on one summarizer call. Kept below STORY_PAGE_STALE_MS so
 * a live worker always settles its row before anyone may reclaim it — a
 * hung call cannot end up racing its own replacement.
 */
const STORY_PAGE_TIMEOUT_MS = 2 * 60 * 1000;

const SUMMARIZER_SYSTEM = `You keep the story memory for a tabletop RPG. Given a transcript of recent play, write one "page" of the story so far as a JSON object:

- "title": a short evocative title for this page (3-6 words).
- "text": a 3-5 sentence narrator-voice summary of what happened and why it matters. Write in the same prose register the GM uses — diegetic, present-tense, sensory.
- "keyEvents": 2-6 short lines the GM must not forget, each starting with one label:
  - "Decision:" a choice the players made, and what it commits them to
  - "Lead:" a clue, promise, threat or question still unresolved
  - "NPC:" something learned about a named character — who they are, what they want, how they stand with the party
  - "Event:" any other turn of the story

Record story, not state. No HP, damage, gold, dice, DCs, modifiers or clock stages — the game tracks those itself, and a copy here would go stale. No meta commentary.

Respond ONLY with valid JSON, no markdown.`;

/** What one summarizer call produced. */
export interface StoryPageDraft {
  title?: string;
  text: string;
  keyEvents: string[];
}

/**
 * Pull a JSON object out of an LLM response that may have surrounded
 * it with markdown fences or stray prose. Order of preference:
 *  1. The raw string is already valid JSON.
 *  2. A ```json … ``` (or bare ```) fenced block.
 *  3. The first balanced `{ … }` substring.
 *
 * Returns the parsed object on success, `null` on any failure. The
 * caller decides whether to retry or fail the page — we never silently
 * store a malformed parse as "complete".
 */
export function parsePageJson(
  raw: string
): { title?: string; text?: string; keyEvents?: unknown } | null {
  if (!raw || !raw.trim()) return null;

  const tryParse = (
    candidate: string
  ): { title?: string; text?: string; keyEvents?: unknown } | null => {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as { title?: string; text?: string; keyEvents?: unknown };
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(raw.trim());
  if (direct) return direct;

  const fenceMatch = raw.match(/```(?:json)?\s*\n?([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    const fenced = tryParse(fenceMatch[1].trim());
    if (fenced) return fenced;
  }

  const firstBrace = raw.indexOf("{");
  const lastBrace = raw.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParse(raw.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  return null;
}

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

  // Only this cadence's own pages count against its quota. Frame play
  // pages committed frames into the same table (server/frames/memory.ts);
  // those cover beats this act's message count knows nothing about.
  const existingPages = await pages.listForSession(sessionId);
  const pagesInThisAct = existingPages.filter(
    (p) => p.actNumber === active.actNumber && p.frameTurns === undefined
  );

  // Skip if a page is already pending — but only if that pending row
  // is *fresh*. A row stuck in `pending` past STORY_PAGE_STALE_MS means
  // the worker crashed mid-generation (server restart, exception
  // outside the try/catch, etc.). Without this escape hatch the
  // cadence would lock forever waiting for a row that will never
  // complete. We treat stale rows as failed-equivalent here and let
  // generateStoryPage's own race-loss handling clean up the row when
  // a fresh trigger fires.
  const now = Date.now();
  const freshPending = pagesInThisAct.filter(
    (p) => p.status === "pending" && now - new Date(p.createdAt).getTime() < STORY_PAGE_STALE_MS
  );
  if (freshPending.length > 0) return false;

  // Fire once per N-turn window. Each completed page covers `everyNTurns`
  // turns; if we already have `floor(turnsInAct / everyNTurns)` complete
  // or pending pages for this act, the next trigger waits for another
  // window.
  //
  // Count only fresh pending + complete against the quota — never `failed`,
  // never stale pending. Counting either of those would block the retry
  // path: after one stuck row the act would stay locked at
  // `length >= expectedPages` until the next full N-turn window arrived,
  // which defeats the failPage → retry-next-turn lifecycle.
  const activePagesInThisAct = [
    ...freshPending,
    ...pagesInThisAct.filter((p) => p.status === "complete"),
  ];
  const expectedPages = Math.floor(turnsInAct / everyNTurns);
  return activePagesInThisAct.length < expectedPages;
}

/**
 * Summarize one window of play into a page draft. The single summarizer
 * behind both play paths: chat hands it act messages, frame memory hands
 * it committed frames.
 *
 * Returns null when the model answered without usable prose — the caller
 * fails the page so it can be retried. Throws on provider error or when
 * the call outlives STORY_PAGE_TIMEOUT_MS.
 */
export async function summarizeStoryPage(opts: {
  sessionId: string;
  pageNumber: number;
  actNumber: number;
  /** Which play path the transcript came from — telemetry only. */
  source: "messages" | "frames";
  transcript: string;
}): Promise<StoryPageDraft | null> {
  const { sessionId, pageNumber, actNumber, source } = opts;
  const model = getModel(undefined, "scene-framer");

  const { text: pageJson } = await withSessionSpan(
    "story-page:generate",
    sessionId,
    { "page.number": pageNumber, "act.number": actNumber, "page.source": source },
    () =>
      generateText({
        model,
        system: SUMMARIZER_SYSTEM,
        prompt: `Summarize this stretch of play:\n\n${opts.transcript.slice(0, STORY_PAGE_TRANSCRIPT_CHARS)}`,
        maxOutputTokens: 400,
        abortSignal: AbortSignal.timeout(STORY_PAGE_TIMEOUT_MS),
        ...getTelemetryConfig("story-page", { sessionId, pageNumber, actNumber, source }),
      })
  );

  // Robust parse — strips markdown fences and trailing prose. A response
  // with no usable `text` is a failed page, never a half-baked complete
  // one: storing it would lock that window in as done.
  const parsed = parsePageJson(pageJson);
  const text = typeof parsed?.text === "string" ? parsed.text.trim() : "";
  if (!text) {
    console.warn(
      `[Story Page] page ${pageNumber} for session ${sessionId} produced no usable text. Raw response: ${pageJson.slice(0, 200)}`
    );
    return null;
  }
  return {
    title: typeof parsed?.title === "string" ? parsed.title : undefined,
    text,
    keyEvents: Array.isArray(parsed?.keyEvents)
      ? parsed.keyEvents.filter((e): e is string => typeof e === "string")
      : [],
  };
}

/** Tell observers a page landed (`STORY_PAGE_READY` on the session channel). */
export function announceStoryPage(
  sessionId: string,
  page: Pick<StoryPage, "id" | "pageNumber" | "actNumber" | "frameTurns">,
  draft: StoryPageDraft
): void {
  try {
    getEventBus().publish(`session:${sessionId}`, {
      id: `story-page-${page.id}`,
      type: "STORY_PAGE_READY",
      channel: `session:${sessionId}`,
      timestamp: Date.now(),
      source: { type: "server" },
      sessionId,
      payload: {
        pageNumber: page.pageNumber,
        actNumber: page.actNumber,
        title: draft.title,
        keyEvents: draft.keyEvents,
        ...(page.frameTurns ? { frameTurns: page.frameTurns } : {}),
      },
    });
  } catch {
    // EventBus may not be available in all contexts
  }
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
export async function generateStoryPage(sessionId: string): Promise<void> {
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

  // Reserve the page row first so concurrent triggers can't race. If
  // the reservation itself fails (e.g. a parallel `after()` hook won
  // the race and tripped the UNIQUE(session_id, page_number) index in
  // bun:sqlite), don't kill the trigger — log and bail. The next turn
  // will see the winner's row and the cadence keeps moving.
  let page: StoryPage;
  try {
    page = await pages.createPagePending({ sessionId, actNumber: active.actNumber });
  } catch (err) {
    console.warn(
      `[Story Page] createPagePending lost a race for session ${sessionId}; skipping this trigger.`,
      err
    );
    return;
  }

  try {
    const draft = await summarizeStoryPage({
      sessionId,
      pageNumber: page.pageNumber,
      actNumber: page.actNumber,
      source: "messages",
      transcript: textContent,
    });
    if (!draft) {
      await pages.failPage(page);
      return;
    }
    if (await pages.completePage(page, draft)) {
      announceStoryPage(sessionId, page, draft);
    }
  } catch (err) {
    console.error(`[Story Page] Failed for page ${page.pageNumber}:`, err);
    await pages.failPage(page);
  }
}
