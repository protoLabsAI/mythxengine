/**
 * StoryPageManager tests — in-memory SQLite.
 *
 * The frame half of the page lifecycle (#710) rests on one promise: a
 * window of committed frames is paged once. These tests hold the storage
 * layer to it — duplicate and concurrent claims, retry after failure,
 * recovery from a dead worker, and a superseded worker's late write.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDatabase, type Database } from "../sqlite/connection.js";
import { initializeSchema } from "../sqlite/schema.js";
import { StoryPageManager } from "../managers/story-page-manager.js";

const SESSION_ID = "session-pages-001";
const STALE_MS = 60_000;

function windowOf(closingFrameId: string, first: number, last: number, actNumber = 1) {
  return {
    sessionId: SESSION_ID,
    actNumber,
    closingFrameId,
    frameTurns: { first, last },
    staleAfterMs: STALE_MS,
  };
}

describe("StoryPageManager", () => {
  let db: Database;
  let pages: StoryPageManager;

  beforeEach(() => {
    db = createDatabase(":memory:");
    initializeSchema(db);
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO sessions (id, name, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ).run(SESSION_ID, "Pages", "{}", now, now);
    pages = new StoryPageManager(db);
  });

  afterEach(() => {
    vi.useRealTimers();
    db.close();
  });

  describe("claimFramePage", () => {
    it("reserves the next page number with the window's provenance", async () => {
      const chat = await pages.createPagePending({ sessionId: SESSION_ID, actNumber: 1 });
      const claim = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));

      expect(claim).toMatchObject({
        pageNumber: chat.pageNumber + 1,
        actNumber: 1,
        status: "pending",
        triggerTurnId: "frame-8-aaaaaaaa",
        frameTurns: { first: 1, last: 8 },
      });
      // Chat pages carry no frame provenance at all.
      expect(chat.triggerTurnId).toBeUndefined();
      expect(chat.frameTurns).toBeUndefined();
    });

    it("declines a window that is complete or still being paged", async () => {
      const claim = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));
      expect(await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8))).toBeNull();

      expect(await pages.completePage(claim!, { text: "The chapel bell tolls." })).toBe(true);
      expect(await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8))).toBeNull();
      expect(await pages.listForSession(SESSION_ID)).toHaveLength(1);
    });

    it("hands a window to exactly one of several concurrent claimants", async () => {
      const claims = await Promise.all(
        Array.from({ length: 5 }, () => pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8)))
      );
      expect(claims.filter(Boolean)).toHaveLength(1);
      expect(await pages.listForSession(SESSION_ID)).toHaveLength(1);
    });

    it("retries a failed window in place: same row, same page number", async () => {
      const first = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));
      await pages.claimFramePage(windowOf("frame-16-bbbbbbbb", 9, 16));
      expect(await pages.failPage(first!)).toBe(true);

      const retry = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));
      expect(retry).toMatchObject({ id: first!.id, pageNumber: first!.pageNumber });
      expect(retry!.status).toBe("pending");
      expect(retry!.completedAt).toBeUndefined();
      expect(await pages.listForSession(SESSION_ID)).toHaveLength(2);
    });

    it("recovers a window whose worker died, and drops that worker's late write", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-09-10T12:00:00.000Z"));
      const dead = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));

      vi.setSystemTime(new Date("2026-09-10T12:00:30.000Z"));
      expect(await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8))).toBeNull();

      vi.setSystemTime(new Date("2026-09-10T12:01:00.000Z"));
      const takeover = await pages.claimFramePage(windowOf("frame-8-aaaaaaaa", 1, 8));
      expect(takeover).toMatchObject({ id: dead!.id, pageNumber: dead!.pageNumber });

      // The first worker surfaces after all. Its claim is gone, so its
      // result lands nowhere and cannot overwrite the takeover's page.
      expect(await pages.completePage(dead!, { text: "Stale summary." })).toBe(false);
      expect(await pages.failPage(dead!)).toBe(false);
      expect(await pages.completePage(takeover!, { text: "Fresh summary." })).toBe(true);
      expect((await pages.getById(dead!.id))?.text).toBe("Fresh summary.");
    });

    it("keeps one row per window at the database level", () => {
      const insert = db.prepare(
        `INSERT INTO story_pages (id, session_id, page_number, act_number, trigger_turn_id, status, created_at)
         VALUES (?, ?, ?, 1, ?, 'pending', ?)`
      );
      const now = new Date().toISOString();
      insert.run("page-a", SESSION_ID, 1, "frame-8-aaaaaaaa", now);
      expect(() => insert.run("page-b", SESSION_ID, 2, "frame-8-aaaaaaaa", now)).toThrow(/UNIQUE/i);
      // Chat pages leave the key NULL and are unaffected by it.
      insert.run("page-c", SESSION_ID, 3, null, now);
      insert.run("page-d", SESSION_ID, 4, null, now);
    });
  });

  describe("schema upgrade", () => {
    it("adds frame provenance to a story_pages table created before it existed", async () => {
      const upgraded = createDatabase(":memory:");
      upgraded.exec(`
        CREATE TABLE story_pages (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          page_number INTEGER NOT NULL CHECK (page_number > 0),
          act_number INTEGER NOT NULL CHECK (act_number > 0),
          title TEXT,
          text TEXT NOT NULL DEFAULT '',
          key_events TEXT,
          trigger_turn_id TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL,
          completed_at TEXT,
          UNIQUE(session_id, page_number)
        )`);
      initializeSchema(upgraded);
      initializeSchema(upgraded); // idempotent on a current database

      const columns = (
        upgraded.prepare("PRAGMA table_info(story_pages)").all() as Array<{
          name: string;
        }>
      ).map((c) => c.name);
      expect(columns).toEqual(expect.arrayContaining(["first_frame_turn", "last_frame_turn"]));

      const claim = await new StoryPageManager(upgraded).claimFramePage(
        windowOf("frame-8-aaaaaaaa", 1, 8)
      );
      expect(claim?.frameTurns).toEqual({ first: 1, last: 8 });
      upgraded.close();
    });
  });

  describe("completion", () => {
    it("settles a page once — a second completion or a late failure is refused", async () => {
      const page = await pages.createPagePending({ sessionId: SESSION_ID, actNumber: 1 });
      expect(
        await pages.completePage(page, {
          title: "Salt",
          text: "It rains.",
          keyEvents: ["Lead: the bell"],
        })
      ).toBe(true);
      expect(await pages.failPage(page)).toBe(false);
      expect(await pages.completePage(page, { text: "Overwrite" })).toBe(false);

      const [stored] = await pages.listCompleteForSession(SESSION_ID);
      expect(stored).toMatchObject({
        title: "Salt",
        text: "It rains.",
        keyEvents: ["Lead: the bell"],
      });
    });
  });
});
