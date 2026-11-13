/**
 * Frame memory — how committed beats outlive the replay window (#710).
 *
 * A frame turn replays the last FRAME_REPLAY_WINDOW committed frames to
 * the GM verbatim (player input, narration, resolution note). Anything
 * older used to leave the GM's context for good, so long sessions forgot
 * the choices the players made, the leads still open and what NPCs had
 * given away.
 *
 * This is not a second memory system. Committed frames feed the story
 * pages chat play already had — `lib/story-page.ts` summarizes, the
 * `story_pages` table stores, `buildGMTurnPromptInputs` reads the
 * complete ones into the prompt's "Story so far" slab. This module owns
 * the frame half:
 *
 *   window  Committed frames group into pages of FRAME_PAGE_SIZE turns,
 *           aligned on the turn number and split at act breaks, so a
 *           page never folds two acts together.
 *   seal    A window is sealed once no later frame can join it: a
 *           stamped frame has committed after it, or any frame past its
 *           turns. Its beats can no longer change (a push only ever
 *           edits the live frame), and because FRAME_PAGE_SIZE ≤
 *           FRAME_REPLAY_WINDOW it seals before its oldest beat leaves
 *           the replay.
 *   claim   A sealed window owns exactly one story_pages row, keyed by
 *           the id of the frame that closes it. Claiming is a single
 *           transaction (StoryPageManager.claimFramePage), so a window
 *           that is complete, or being paged right now, is never paged
 *           again — whoever asks, however often.
 *   retry   A failed or abandoned claim is taken again, in place, by a
 *           later pass — up to FRAME_PAGE_MAX_ATTEMPTS attempts in all.
 *           Past that the window is given up and stays failed.
 *
 * This module is framework-free: the turn executor imports its replay
 * window from here, and the executor is the planned host-neutral GM-turn
 * port (#664). Scheduling a pass after the response — Next's `after()` —
 * lives in ./schedule-memory.ts, which only the frame turn route
 * imports. A pass reads only persisted state, so a pass that never
 * ran — crash, restart — is caught up by the next one.
 * docs/dev/frame-memory.md has the whole picture, including what enters
 * each GM call.
 */

import type { StoryPage } from "@mythxengine/storage";
import type { GameFrame } from "@mythxengine/types";
import { getSessionManager, getStoryPageManager } from "../../lib/sqlite-tool-context";
import {
  STORY_PAGE_STALE_MS,
  STORY_PAGE_TRANSCRIPT_CHARS,
  announceStoryPage,
  summarizeStoryPage,
} from "../../lib/story-page";

/**
 * How many committed frames each turn replays verbatim as conversation
 * memory. Each contributes a user message (the stored player input) and
 * an assistant message (the narration) — 2–5 sentences per frame keeps
 * four around 1K tokens, re-sent on every step. Older beats reach the GM
 * as story pages.
 */
export const FRAME_REPLAY_WINDOW = 4;

/**
 * Frame turns per story page. Must not exceed FRAME_REPLAY_WINDOW: a
 * window seals when the frame after it commits, and has to seal before
 * its oldest beat drops out of the replay.
 */
export const FRAME_PAGE_SIZE = 4;

/**
 * Summarizer calls one pass may make. Steady play seals one window per
 * FRAME_PAGE_SIZE turns; this is headroom for catching up after an
 * outage without turning one turn into a burst of inference.
 */
export const MAX_SUMMARIES_PER_PASS = 2;

/**
 * Summarizer attempts one window gets, the first included. A window whose
 * summary fails every time — a refusal, JSON cut off at the output cap —
 * would otherwise be retried on every committed turn for the rest of the
 * session. Three covers a transient provider error or one bad reply;
 * past it the window is given up and stays failed, and its beats reach
 * the GM only while they are still in the replay. The count lives on the
 * story_pages row, so it holds across restarts.
 */
export const FRAME_PAGE_MAX_ATTEMPTS = 3;

/** How beats are joined in a window's transcript. */
const BEAT_SEPARATOR = "\n\n";

/** A run of committed frames that becomes one story page. */
export interface FrameWindow {
  actNumber: number;
  /** Committed frames, oldest first. */
  frames: GameFrame[];
  /** The frame that closes the window. Its id keys the page. */
  closingFrameId: string;
  turns: { first: number; last: number };
}

/** What one pass did, by closing frame id. */
export interface FrameMemoryPass {
  /** Windows this pass turned into complete pages. */
  completed: string[];
  /**
   * Windows this pass tried and could not page. A later pass retries
   * them, until a window has had FRAME_PAGE_MAX_ATTEMPTS attempts.
   */
  failed: string[];
}

/**
 * The sealed page windows in a frame history, oldest first.
 *
 * Pure — the plan derives from the history alone, so every pass, in any
 * process, agrees on the windows and their keys. Windows are aligned on
 * the turn number rather than on the first frame still held, so dropping
 * the oldest frames off the capped history cannot shift them.
 *
 * A frame with no act stamp (committed before stamping existed, or while
 * the executor could not read the act) cannot be placed in an act, so it
 * is left out: memory loses that one beat. It must not decide sealing
 * either. A stamped frame that
 * commits after it can still join the window before it, so sealing that
 * window on the unstamped frame would page it early and then page it
 * again, under a new key, once the next frame joined. A window is sealed
 * once nothing later can join it: a stamped frame after its last beat
 * (which is in a later page or a later act), or any frame past its turns.
 */
export function sealedFrameWindows(history: readonly GameFrame[]): FrameWindow[] {
  const pageOf = (turn: number) => Math.floor((turn - 1) / FRAME_PAGE_SIZE);
  const latestTurn = Math.max(0, ...history.map((frame) => frame.turn));
  let latestStampedTurn = 0;
  const groups = new Map<string, { actNumber: number; page: number; frames: GameFrame[] }>();
  for (const frame of [...history].sort((a, b) => a.turn - b.turn)) {
    const { actNumber } = frame;
    if (actNumber === undefined) continue;
    latestStampedTurn = frame.turn;
    const page = pageOf(frame.turn);
    const key = `${actNumber}:${page}`;
    const group = groups.get(key) ?? { actNumber, page, frames: [] };
    group.frames.push(frame);
    groups.set(key, group);
  }

  const windows: FrameWindow[] = [];
  for (const { actNumber, page, frames } of groups.values()) {
    const first = frames[0];
    const last = frames[frames.length - 1];
    const sealed = latestStampedTurn > last.turn || pageOf(latestTurn) > page;
    if (!sealed) continue; // the live frame, or a frame that may yet join, keeps it open
    windows.push({
      actNumber,
      frames,
      closingFrameId: last.id,
      turns: { first: first.turn, last: last.turn },
    });
  }
  return windows;
}

/**
 * What the summarizer reads for a window: per beat, what the player did
 * and what the GM said, plus who spoke and how any roll landed. Only the
 * outcome tier of a roll — the numbers behind it are state, and state
 * reaches the GM from the session snapshot. Each beat gets an even share
 * of the transcript budget, so one long beat cannot crowd out the rest.
 * The separators come out of the budget first: the summarizer cuts its
 * input at STORY_PAGE_TRANSCRIPT_CHARS, and without them counted that cut
 * would land in the newest beat.
 */
export function renderFrameTranscript(window: FrameWindow): string {
  const beats = window.frames.length;
  const separators = BEAT_SEPARATOR.length * Math.max(0, beats - 1);
  const share = Math.floor((STORY_PAGE_TRANSCRIPT_CHARS - separators) / beats);
  return window.frames.map((frame) => clip(renderBeat(frame), share)).join(BEAT_SEPARATOR);
}

function renderBeat(frame: GameFrame): string {
  const scene = [frame.location, frame.sceneType].filter(Boolean).join(" · ");
  const lines = [`[Turn ${frame.turn} · ${scene}]`];
  if (frame.playerInput) lines.push(`Player: ${frame.playerInput}`);
  lines.push(`GM: ${frame.narration}`);
  if (frame.dialogue) lines.push(`${frame.dialogue.npcName}: "${frame.dialogue.text}"`);
  if (frame.resolution) {
    const pushed = frame.resolution.pushed ? " (pushed)" : "";
    lines.push(`Outcome: ${frame.resolution.tier.replace(/_/g, " ")}${pushed}`);
  }
  return lines.join("\n");
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * Page every sealed window that has no complete page yet and has not
 * been given up, up to MAX_SUMMARIES_PER_PASS summarizer calls.
 *
 * Windows never tried go first, oldest first, then retries — so a window
 * whose summary keeps failing cannot hold back the ones sealed after it.
 * The pass stops at the first failure: a failing summarizer is retried
 * once per pass, not hammered, and each window at most
 * FRAME_PAGE_MAX_ATTEMPTS times in all.
 *
 * Framework-free: a host runs it after a frame commits, in whatever
 * background mechanism it has (the Next route: ./schedule-memory.ts).
 */
export async function compactFrameMemory(sessionId: string): Promise<FrameMemoryPass> {
  const pass: FrameMemoryPass = { completed: [], failed: [] };
  const session = await getSessionManager().get(sessionId);
  if (!session) return pass;

  const world = (session.worldState ?? {}) as { frameHistory?: unknown };
  const history = Array.isArray(world.frameHistory) ? (world.frameHistory as GameFrame[]) : [];
  const windows = sealedFrameWindows(history);
  if (windows.length === 0) return pass;

  const pages = getStoryPageManager();
  const byWindow = new Map<string, StoryPage>();
  for (const page of await pages.listForSession(sessionId)) {
    if (page.triggerTurnId) byWindow.set(page.triggerTurnId, page);
  }
  const givenUp = (page: StoryPage) =>
    page.status === "failed" && page.attempts >= FRAME_PAGE_MAX_ATTEMPTS;
  const due = windows
    .filter((window) => {
      const page = byWindow.get(window.closingFrameId);
      return !page || (page.status !== "complete" && !givenUp(page));
    })
    // Stable sort: untried windows ahead of retries, oldest first in each.
    .sort(
      (a, b) => Number(byWindow.has(a.closingFrameId)) - Number(byWindow.has(b.closingFrameId))
    );

  let calls = 0;
  for (const window of due) {
    if (calls >= MAX_SUMMARIES_PER_PASS) break;
    const claim = await pages.claimFramePage({
      sessionId,
      actNumber: window.actNumber,
      closingFrameId: window.closingFrameId,
      frameTurns: window.turns,
      staleAfterMs: STORY_PAGE_STALE_MS,
      maxAttempts: FRAME_PAGE_MAX_ATTEMPTS,
    });
    if (!claim) continue; // complete, given up, or being paged by someone else right now
    calls += 1;

    const outcome = await pageWindow(sessionId, claim, window);
    if (outcome === "complete") pass.completed.push(window.closingFrameId);
    if (outcome === "failed") {
      pass.failed.push(window.closingFrameId);
      break;
    }
  }
  return pass;
}

/** Summarize one claimed window and settle its row. */
async function pageWindow(
  sessionId: string,
  claim: StoryPage,
  window: FrameWindow
): Promise<"complete" | "failed" | "superseded"> {
  const pages = getStoryPageManager();
  const label = `page ${claim.pageNumber} (turns ${window.turns.first}–${window.turns.last})`;
  const fail = async (): Promise<"failed"> => {
    await pages.failPage(claim);
    if (claim.attempts >= FRAME_PAGE_MAX_ATTEMPTS) {
      console.warn(
        `[frame-memory] giving up on ${label} for session ${sessionId} after ${claim.attempts} failed attempts; it stays failed and is not retried`
      );
    }
    return "failed";
  };
  try {
    const draft = await summarizeStoryPage({
      sessionId,
      pageNumber: claim.pageNumber,
      actNumber: claim.actNumber,
      source: "frames",
      transcript: renderFrameTranscript(window),
    });
    if (!draft) return await fail();
    if (!(await pages.completePage(claim, draft))) return "superseded";
    announceStoryPage(sessionId, claim, draft);
    return "complete";
  } catch (err) {
    console.error(`[frame-memory] ${label} failed for session ${sessionId}:`, err);
    return await fail();
  }
}
