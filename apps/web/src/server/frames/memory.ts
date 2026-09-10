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
 *   seal    A window is sealed once a later frame has committed. Its
 *           beats can no longer change (a push only ever edits the live
 *           frame), and because FRAME_PAGE_SIZE ≤ FRAME_REPLAY_WINDOW it
 *           seals before its oldest beat leaves the replay.
 *   claim   A sealed window owns exactly one story_pages row, keyed by
 *           the id of the frame that closes it. Claiming is a single
 *           transaction (StoryPageManager.claimFramePage), so a window
 *           that is complete, or being paged right now, is never paged
 *           again — whoever asks, however often.
 *   retry   A failed or abandoned claim is taken again, in place, by a
 *           later pass.
 *
 * Ownership: the frame turn route schedules one pass after every turn
 * that commits a frame (`scheduleFrameMemory`, via next/server's
 * `after()`), detached from the response. A pass reads only persisted
 * state, so a pass that never ran — crash, restart — is caught up by the
 * next one. docs/dev/frame-memory.md has the whole picture, including
 * what enters each GM call.
 */

import { after } from "next/server";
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
 * eight around 1-2K tokens. Older beats reach the GM as story pages.
 */
export const FRAME_REPLAY_WINDOW = 8;

/**
 * Frame turns per story page. Must not exceed FRAME_REPLAY_WINDOW: a
 * window seals when the frame after it commits, and has to seal before
 * its oldest beat drops out of the replay.
 */
export const FRAME_PAGE_SIZE = 8;

/**
 * Summarizer calls one pass may make. Steady play seals one window per
 * FRAME_PAGE_SIZE turns; this is headroom for catching up after an
 * outage without turning one turn into a burst of inference.
 */
const MAX_SUMMARIES_PER_PASS = 2;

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
  /** Windows this pass tried and could not page. A later pass retries them. */
  failed: string[];
}

/**
 * The sealed page windows in a frame history, oldest first.
 *
 * Pure — the plan derives from the history alone, so every pass, in any
 * process, agrees on the windows and their keys. Windows are aligned on
 * the turn number rather than on the first frame still held, so dropping
 * the oldest frames off the capped history cannot shift them. A frame
 * with no act stamp cannot be placed in an act and is not paged.
 */
export function sealedFrameWindows(history: readonly GameFrame[]): FrameWindow[] {
  const latestTurn = Math.max(0, ...history.map((frame) => frame.turn));
  const groups = new Map<string, { actNumber: number; frames: GameFrame[] }>();
  for (const frame of [...history].sort((a, b) => a.turn - b.turn)) {
    const { actNumber } = frame;
    if (actNumber === undefined) continue;
    const key = `${actNumber}:${Math.floor((frame.turn - 1) / FRAME_PAGE_SIZE)}`;
    const group = groups.get(key) ?? { actNumber, frames: [] };
    group.frames.push(frame);
    groups.set(key, group);
  }

  const windows: FrameWindow[] = [];
  for (const { actNumber, frames } of groups.values()) {
    const first = frames[0];
    const last = frames[frames.length - 1];
    if (last.turn >= latestTurn) continue; // the live frame's window is still open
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
 */
export function renderFrameTranscript(window: FrameWindow): string {
  const share = Math.floor(STORY_PAGE_TRANSCRIPT_CHARS / window.frames.length);
  return window.frames.map((frame) => clip(renderBeat(frame), share)).join("\n\n");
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
 * Page every sealed window that has no complete page yet, up to
 * MAX_SUMMARIES_PER_PASS summarizer calls.
 *
 * Windows never tried go first, oldest first, then retries — so a window
 * whose summary keeps failing cannot hold back the ones sealed after it.
 * The pass stops at the first failure: a failing summarizer is retried
 * once per pass, not hammered.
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
  const due = windows
    .filter((window) => byWindow.get(window.closingFrameId)?.status !== "complete")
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
    });
    if (!claim) continue; // complete, or being paged by someone else right now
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
  try {
    const draft = await summarizeStoryPage({
      sessionId,
      pageNumber: claim.pageNumber,
      actNumber: claim.actNumber,
      source: "frames",
      transcript: renderFrameTranscript(window),
    });
    if (!draft) {
      await pages.failPage(claim);
      return "failed";
    }
    if (!(await pages.completePage(claim, draft))) return "superseded";
    announceStoryPage(sessionId, claim, draft);
    return "complete";
  } catch (err) {
    console.error(
      `[frame-memory] page ${claim.pageNumber} (turns ${window.turns.first}–${window.turns.last}) failed for session ${sessionId}:`,
      err
    );
    await pages.failPage(claim);
    return "failed";
  }
}

/**
 * Run a frame-memory pass after the response has gone out. The frame
 * turn route calls this once a turn has committed its frame; any other
 * path that commits frames must call it the same way. Never throws —
 * memory is best effort, and a committed turn still answers 200.
 */
export function scheduleFrameMemory(sessionId: string): void {
  try {
    after(async () => {
      try {
        const pass = await compactFrameMemory(sessionId);
        if (pass.completed.length > 0 || pass.failed.length > 0) {
          console.log(
            `[frame-memory] session=${sessionId} paged=${pass.completed.length} failed=${pass.failed.length}`
          );
        }
      } catch (err) {
        console.error(`[frame-memory] pass failed for session ${sessionId} (non-fatal):`, err);
      }
    });
  } catch (err) {
    console.error(`[frame-memory] could not schedule a pass for session ${sessionId}:`, err);
  }
}
