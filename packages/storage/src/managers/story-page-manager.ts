/**
 * StoryPageManager — SQLite-backed manager for story-page storage.
 *
 * Story pages are narrator-voice summaries of ~8-turn windows within
 * an act — the compressible-history unit the GM prompt's "Story so
 * far" slab renders (context-compaction Phase B, #70).
 *
 * Lifecycle:
 *   1. A trigger reserves a pending row:
 *      - chat play: `createPagePending` takes the next page_number every
 *        Nth turn of act messages;
 *      - frame play: `claimFramePage` claims the one row that belongs
 *        to a window of committed frames, or declines (#710).
 *   2. The generator runs the LLM call → `completePage` fills in
 *      title/text/keyEvents.
 *   3. On generator failure → `failPage` flips status to 'failed' so a
 *      later trigger can retry. Frame play retries a window in place, up
 *      to the attempt cap its caller passes; `attempts` counts the tries.
 *
 * `completePage` and `failPage` take the reserved row, not just its id:
 * the row's `createdAt` is its claim token, and a write from a worker
 * whose claim has since been taken over lands nowhere.
 *
 * See docs/context-compaction-architecture.md §3 for the design and
 * docs/dev/frame-memory.md for the frame half.
 */

import { randomUUID } from "crypto";
import type { Database, Statement } from "../sqlite/connection.js";

export type StoryPageStatus = "pending" | "complete" | "failed";

/** Inclusive range of committed frame turns a frame page summarizes. */
export interface StoryPageFrameTurns {
  first: number;
  last: number;
}

export interface StoryPage {
  id: string;
  sessionId: string;
  pageNumber: number;
  actNumber: number;
  title?: string;
  text: string;
  keyEvents?: string[];
  /**
   * Frame pages only: id of the committed frame that closes the page's
   * window. Provenance back to the frame history, and the key that makes
   * paging a window idempotent. Undefined for chat (act-message) pages.
   */
  triggerTurnId?: string;
  /** Frame pages only: the frame turns summarized. Undefined for chat pages. */
  frameTurns?: StoryPageFrameTurns;
  status: StoryPageStatus;
  /**
   * Summarizer attempts started on this row: 1 when it is reserved, +1
   * each time a frame page is reclaimed for a retry. `claimFramePage`
   * stops reclaiming at the caller's cap, so past it a failed window
   * stays failed.
   */
  attempts: number;
  /**
   * When the current attempt claimed the row. Doubles as the claim token
   * `completePage` / `failPage` check; a frame page's retry restamps it.
   */
  createdAt: string;
  completedAt?: string;
}

/** The part of a reserved row that identifies one attempt at it. */
export type StoryPageClaim = Pick<StoryPage, "id" | "createdAt">;

interface StoryPageRow {
  id: string;
  session_id: string;
  page_number: number;
  act_number: number;
  title: string | null;
  text: string;
  key_events: string | null;
  trigger_turn_id: string | null;
  first_frame_turn: number | null;
  last_frame_turn: number | null;
  attempts: number;
  status: string;
  created_at: string;
  completed_at: string | null;
}

function safeJsonParse<T>(json: string, fallback: T, context: string): T {
  try {
    return JSON.parse(json) as T;
  } catch (err) {
    console.error(`[StoryPageManager] Corrupted JSON in ${context}:`, err);
    return fallback;
  }
}

function rowToStoryPage(row: StoryPageRow): StoryPage {
  return {
    id: row.id,
    sessionId: row.session_id,
    pageNumber: row.page_number,
    actNumber: row.act_number,
    title: row.title ?? undefined,
    text: row.text,
    keyEvents: row.key_events
      ? safeJsonParse<string[]>(row.key_events, [], `page ${row.id} key_events`)
      : undefined,
    triggerTurnId: row.trigger_turn_id ?? undefined,
    frameTurns:
      row.first_frame_turn != null && row.last_frame_turn != null
        ? { first: row.first_frame_turn, last: row.last_frame_turn }
        : undefined,
    status: row.status as StoryPageStatus,
    attempts: row.attempts,
    createdAt: row.created_at,
    completedAt: row.completed_at ?? undefined,
  };
}

export class StoryPageManager {
  private db: Database;
  private stmts: {
    insert: Statement;
    listForSession: Statement;
    listCompleteForSession: Statement;
    maxPageNumber: Statement;
    getById: Statement;
    getByFrameWindow: Statement;
    reclaim: Statement;
    completePage: Statement;
    failPage: Statement;
  };

  constructor(db: Database) {
    this.db = db;
    this.stmts = {
      insert: db.prepare(`
        INSERT INTO story_pages
          (id, session_id, page_number, act_number, trigger_turn_id,
           first_frame_turn, last_frame_turn, attempts, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)
      `),
      listForSession: db.prepare(`
        SELECT * FROM story_pages
        WHERE session_id = ?
        ORDER BY page_number ASC
      `),
      listCompleteForSession: db.prepare(`
        SELECT * FROM story_pages
        WHERE session_id = ? AND status = 'complete'
        ORDER BY page_number ASC
      `),
      maxPageNumber: db.prepare(`
        SELECT COALESCE(MAX(page_number), 0) AS max_num
        FROM story_pages
        WHERE session_id = ?
      `),
      getById: db.prepare(`SELECT * FROM story_pages WHERE id = ?`),
      getByFrameWindow: db.prepare(`
        SELECT * FROM story_pages
        WHERE session_id = ? AND trigger_turn_id = ?
      `),
      reclaim: db.prepare(`
        UPDATE story_pages
        SET status = 'pending',
            act_number = ?,
            first_frame_turn = ?,
            last_frame_turn = ?,
            attempts = attempts + 1,
            created_at = ?,
            completed_at = NULL
        WHERE id = ?
      `),
      completePage: db.prepare(`
        UPDATE story_pages
        SET status = 'complete',
            title = ?,
            text = ?,
            key_events = ?,
            completed_at = ?
        WHERE id = ? AND status = 'pending' AND created_at = ?
      `),
      failPage: db.prepare(`
        UPDATE story_pages
        SET status = 'failed',
            completed_at = ?
        WHERE id = ? AND status = 'pending' AND created_at = ?
      `),
    };
  }

  /**
   * Reserve the next page row for a session as `pending`. Caller is the
   * chat trigger (act-message turn counter); the generator backfills via
   * `completePage` when the LLM call returns.
   *
   * Wraps the MAX(page_number) read + INSERT in a transaction so two
   * concurrent triggers can't reserve the same page_number — the
   * UNIQUE(session_id, page_number) index would otherwise turn one
   * into a constraint failure. ActManager.closeAct uses the same
   * pattern for the same reason.
   */
  async createPagePending(opts: { sessionId: string; actNumber: number }): Promise<StoryPage> {
    const id = `page-${randomUUID()}`;
    const now = new Date().toISOString();

    const reserve = this.db.transaction(() => {
      const max = this.stmts.maxPageNumber.get(opts.sessionId) as { max_num: number } | undefined;
      const pageNumber = (max?.max_num ?? 0) + 1;

      this.stmts.insert.run(id, opts.sessionId, pageNumber, opts.actNumber, null, null, null, now);

      return this.stmts.getById.get(id) as StoryPageRow;
    });

    return rowToStoryPage(reserve());
  }

  /**
   * Claim the page for one window of committed frames — frame play's
   * idempotent way into the page lifecycle (#710).
   *
   * A window is identified by the id of the frame that closes it, stored
   * as `trigger_turn_id` (unique per session). In one transaction:
   *
   * - no row yet → reserve the next page number as `pending`, attempt 1;
   * - a `failed` row, or a `pending` row older than `staleAfterMs` (its
   *   worker died), with fewer than `maxAttempts` attempts → reclaim it
   *   in place: same id, same page number, `pending` again with a fresh
   *   `createdAt`, one more attempt;
   * - the same, but out of attempts → null. The window is given up and
   *   stays `failed`; a dead worker's row on its last attempt is settled
   *   as `failed` here, since nobody else will;
   * - a `complete` row, or a `pending` row inside `staleAfterMs` → null.
   *   The window is already paged, or someone is paging it now.
   *
   * So a retried request, a duplicate trigger or a second process can
   * never buy a second inference for the same beats while the first is
   * alive, and a window whose summary always fails costs `maxAttempts`
   * calls in all. The caller writes the result back with `completePage`
   * / `failPage`, passing the returned row as the claim.
   */
  async claimFramePage(opts: {
    sessionId: string;
    actNumber: number;
    closingFrameId: string;
    frameTurns: StoryPageFrameTurns;
    staleAfterMs: number;
    /** Most summarizer attempts one window gets, counting the first. */
    maxAttempts: number;
  }): Promise<StoryPage | null> {
    const claim = this.db.transaction((): StoryPageRow | null => {
      const now = Date.now();
      const stamp = new Date(now).toISOString();
      const existing = this.stmts.getByFrameWindow.get(opts.sessionId, opts.closingFrameId) as
        | StoryPageRow
        | null
        | undefined;

      if (existing != null) {
        const abandoned =
          existing.status === "failed" ||
          (existing.status === "pending" &&
            now - new Date(existing.created_at).getTime() >= opts.staleAfterMs);
        if (!abandoned) return null;
        if (existing.attempts >= opts.maxAttempts) {
          if (existing.status === "pending") {
            this.stmts.failPage.run(stamp, existing.id, existing.created_at);
            console.warn(
              `[StoryPageManager] page ${existing.page_number} for session ${opts.sessionId} lost its worker on attempt ${existing.attempts} of ${opts.maxAttempts}; settled as failed and given up`
            );
          }
          return null;
        }
        this.stmts.reclaim.run(
          opts.actNumber,
          opts.frameTurns.first,
          opts.frameTurns.last,
          stamp,
          existing.id
        );
        return this.stmts.getById.get(existing.id) as StoryPageRow;
      }

      const max = this.stmts.maxPageNumber.get(opts.sessionId) as { max_num: number } | undefined;
      const id = `page-${randomUUID()}`;
      this.stmts.insert.run(
        id,
        opts.sessionId,
        (max?.max_num ?? 0) + 1,
        opts.actNumber,
        opts.closingFrameId,
        opts.frameTurns.first,
        opts.frameTurns.last,
        stamp
      );
      return this.stmts.getById.get(id) as StoryPageRow;
    });

    const row = claim();
    return row ? rowToStoryPage(row) : null;
  }

  /**
   * Backfill a reserved page with the generator's output. Returns false,
   * writing nothing, when `claim` no longer holds the row — it was
   * reclaimed after going stale, or already settled.
   */
  async completePage(
    claim: StoryPageClaim,
    update: { title?: string; text: string; keyEvents?: string[] }
  ): Promise<boolean> {
    const result = this.stmts.completePage.run(
      update.title ?? null,
      update.text,
      update.keyEvents ? JSON.stringify(update.keyEvents) : null,
      new Date().toISOString(),
      claim.id,
      claim.createdAt
    );
    return Number(result.changes) > 0;
  }

  /**
   * Mark a reserved page as failed so a later trigger can retry it. Same
   * claim rule as `completePage`.
   */
  async failPage(claim: StoryPageClaim): Promise<boolean> {
    const result = this.stmts.failPage.run(new Date().toISOString(), claim.id, claim.createdAt);
    return Number(result.changes) > 0;
  }

  /** All pages for a session, ordered by page_number. Includes pending/failed. */
  async listForSession(sessionId: string): Promise<StoryPage[]> {
    const rows = this.stmts.listForSession.all(sessionId) as StoryPageRow[];
    return rows.map(rowToStoryPage);
  }

  /** Complete pages only — what GM prompt assembly renders. */
  async listCompleteForSession(sessionId: string): Promise<StoryPage[]> {
    const rows = this.stmts.listCompleteForSession.all(sessionId) as StoryPageRow[];
    return rows.map(rowToStoryPage);
  }

  async getById(id: string): Promise<StoryPage | null> {
    const row = this.stmts.getById.get(id) as StoryPageRow | undefined;
    return row ? rowToStoryPage(row) : null;
  }
}
