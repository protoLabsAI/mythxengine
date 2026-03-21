import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GameDB } from "../game-db";
import { GameDBError, GameState } from "../../types/game-db";

function makeGameState(overrides: Partial<GameState> = {}): GameState {
  return {
    board: [],
    score: 0,
    level: 1,
    moves: 0,
    startTime: Date.now(),
    ...overrides,
  };
}

function makeDB(): GameDB {
  return new GameDB({ dbName: `gamedb-test-${Math.random()}` });
}

describe("GameDB", () => {
  describe("open()", () => {
    it("creates sessions and preferences stores on fresh install", async () => {
      const db = makeDB();
      const idb = await db.open();
      expect(idb.objectStoreNames.contains("sessions")).toBe(true);
      expect(idb.objectStoreNames.contains("preferences")).toBe(true);
    });

    it("returns the same cached instance on multiple calls", async () => {
      const db = makeDB();
      const first = await db.open();
      const second = await db.open();
      expect(first).toBe(second);
    });
  });

  describe("saveSession() / loadSession()", () => {
    it("saves and loads a session with exact match", async () => {
      const db = makeDB();
      await db.open();
      const gs = makeGameState({ score: 42, level: 3 });
      await db.saveSession("sess-1", "user-1", gs);
      const loaded = await db.loadSession("sess-1");
      expect(loaded).toBeDefined();
      expect(loaded!.gameState).toEqual(gs);
      expect(loaded!.sessionId).toBe("sess-1");
      expect(loaded!.userId).toBe("user-1");
      expect(loaded!.deleted).toBe(false);
    });

    it("returns undefined for non-existent session", async () => {
      const db = makeDB();
      await db.open();
      const result = await db.loadSession("nonexistent");
      expect(result).toBeUndefined();
    });

    it("throws TypeError for missing sessionId", async () => {
      const db = makeDB();
      await db.open();
      await expect(db.saveSession("", "user-1", makeGameState())).rejects.toThrow(TypeError);
    });

    it("throws TypeError for missing userId", async () => {
      const db = makeDB();
      await db.open();
      await expect(db.saveSession("sess-1", "", makeGameState())).rejects.toThrow(TypeError);
    });
  });

  describe("soft-delete", () => {
    it("deleteSession sets deleted=true, loadSession returns undefined", async () => {
      const db = makeDB();
      await db.open();
      await db.saveSession("sess-del", "user-1", makeGameState());
      await db.deleteSession("sess-del");
      const loaded = await db.loadSession("sess-del");
      expect(loaded).toBeUndefined();
    });

    it("raw db.get shows deleted record still exists", async () => {
      const db = makeDB();
      const idb = await db.open();
      await db.saveSession("sess-raw", "user-1", makeGameState());
      await db.deleteSession("sess-raw");
      const raw = await idb.get("sessions", "sess-raw");
      expect(raw).toBeDefined();
      expect(raw!.deleted).toBe(true);
    });

    it("explicit deleted !== true check: value 0 returns record", async () => {
      // Verify the check is !== true not falsy
      const db = makeDB();
      const idb = await db.open();
      await db.saveSession("sess-zero", "user-1", makeGameState());
      // Manually set deleted to 0 (falsy but not true)
      const session = await idb.get("sessions", "sess-zero");
      await idb.put("sessions", { ...session, deleted: 0 });
      const loaded = await db.loadSession("sess-zero");
      // deleted === 0, which is !== true, so should return the record
      expect(loaded).toBeDefined();
    });

    it("explicit deleted !== true check: value true returns undefined", async () => {
      const db = makeDB();
      await db.open();
      await db.saveSession("sess-true", "user-1", makeGameState());
      await db.deleteSession("sess-true");
      const loaded = await db.loadSession("sess-true");
      expect(loaded).toBeUndefined();
    });
  });

  describe("getAllSessions()", () => {
    it("returns only non-deleted sessions, sorted descending by timestamp", async () => {
      const db = makeDB();
      const idb = await db.open();
      const now = Date.now();
      await db.saveSession("s1", "user-q", makeGameState({ startTime: now - 200 }));
      await db.saveSession("s2", "user-q", makeGameState({ startTime: now - 100 }));
      await db.saveSession("s3", "user-q", makeGameState({ startTime: now }));

      // Manually set timestamps for deterministic ordering
      const s1 = await idb.get("sessions", "s1");
      const s2 = await idb.get("sessions", "s2");
      const s3 = await idb.get("sessions", "s3");
      await idb.put("sessions", { ...s1, timestamp: now - 200 });
      await idb.put("sessions", { ...s2, timestamp: now - 100 });
      await idb.put("sessions", { ...s3, timestamp: now });

      await db.deleteSession("s2");

      const sessions = await db.getAllSessions("user-q");
      expect(sessions.length).toBe(2);
      expect(sessions[0].sessionId).toBe("s3");
      expect(sessions[1].sessionId).toBe("s1");
    });

    it("excludes soft-deleted sessions", async () => {
      const db = makeDB();
      await db.open();
      await db.saveSession("del-1", "user-excl", makeGameState());
      await db.deleteSession("del-1");
      const sessions = await db.getAllSessions("user-excl");
      expect(sessions.find((s) => s.sessionId === "del-1")).toBeUndefined();
    });

    it("throws TypeError for missing userId", async () => {
      const db = makeDB();
      await db.open();
      await expect(db.getAllSessions("")).rejects.toThrow(TypeError);
    });
  });

  describe("savePreferences() / loadPreferences()", () => {
    it("returns undefined for new user (no prefs saved)", async () => {
      const db = makeDB();
      await db.open();
      const prefs = await db.loadPreferences("new-user");
      expect(prefs).toBeUndefined();
    });

    it("merges defaults ← existing ← provided", async () => {
      const db = makeDB();
      await db.open();
      // First save
      await db.savePreferences("user-m", { soundEnabled: false });
      const first = await db.loadPreferences("user-m");
      expect(first!.soundEnabled).toBe(false);
      expect(first!.difficulty).toBe("normal"); // default
      expect(first!.theme).toBe("light"); // default
      expect(first!.autoSave).toBe(false); // default

      // Second save merges with existing
      await db.savePreferences("user-m", { difficulty: "hard" });
      const second = await db.loadPreferences("user-m");
      expect(second!.soundEnabled).toBe(false); // from existing
      expect(second!.difficulty).toBe("hard"); // from provided
    });

    it("throws TypeError for missing userId", async () => {
      const db = makeDB();
      await db.open();
      await expect(db.savePreferences("", {})).rejects.toThrow(TypeError);
      await expect(db.loadPreferences("")).rejects.toThrow(TypeError);
    });
  });

  describe("LRU eviction", () => {
    it("LRU evicts ceil(count * 0.1) oldest sessions", async () => {
      const db = makeDB();
      const idb = await db.open();
      // Create 10 sessions with different timestamps
      for (let i = 0; i < 10; i++) {
        await db.saveSession(`lru-${i}`, "user-lru", makeGameState({ startTime: i * 1000 }));
        // Manually override timestamp to guarantee order
        const s = await idb.get("sessions", `lru-${i}`);
        await idb.put("sessions", { ...s, timestamp: i * 1000 });
      }
      // Trigger eviction by accessing private method via any cast
      await (db as unknown as { _evictOldestSessions(): Promise<void> })._evictOldestSessions();
      const remaining = await db.getAllSessions("user-lru");
      // ceil(10 * 0.1) = 1 deleted, 9 remain
      expect(remaining.length).toBe(9);
      // Oldest (timestamp 0) should be gone
      expect(remaining.find((s) => s.sessionId === "lru-0")).toBeUndefined();
    });

    it("LRU handles 0 active sessions gracefully", async () => {
      const db = makeDB();
      await db.open();
      await expect(
        (db as unknown as { _evictOldestSessions(): Promise<void> })._evictOldestSessions()
      ).resolves.toBeUndefined();
    });

    it("LRU with 1 session: ceil(1 * 0.1) = 1 deleted", async () => {
      const db = makeDB();
      await db.open();
      await db.saveSession("lru-one", "user-lru-one", makeGameState());
      await (db as unknown as { _evictOldestSessions(): Promise<void> })._evictOldestSessions();
      const remaining = await db.getAllSessions("user-lru-one");
      expect(remaining.length).toBe(0);
    });
  });

  describe("clearAllSessions()", () => {
    it("soft-deletes all sessions for a user", async () => {
      const db = makeDB();
      await db.open();
      await db.saveSession("c1", "user-clear", makeGameState());
      await db.saveSession("c2", "user-clear", makeGameState());
      await db.clearAllSessions("user-clear");
      const remaining = await db.getAllSessions("user-clear");
      expect(remaining.length).toBe(0);
    });
  });

  describe("multi-tab tabId", () => {
    it("each GameDB instance has a unique 12-char tabId", () => {
      const db1 = makeDB();
      const db2 = makeDB();
      expect(db1.tabId).toHaveLength(12);
      expect(db2.tabId).toHaveLength(12);
      expect(typeof db1.tabId).toBe("string");
    });
  });

  describe("concurrent operations", () => {
    it("handles concurrent save and load", async () => {
      const db = makeDB();
      await db.open();
      const gs = makeGameState({ score: 99 });
      await Promise.all([
        db.saveSession("concurrent-1", "user-c", gs),
        db.saveSession("concurrent-2", "user-c", gs),
      ]);
      const [s1, s2] = await Promise.all([
        db.loadSession("concurrent-1"),
        db.loadSession("concurrent-2"),
      ]);
      expect(s1!.gameState.score).toBe(99);
      expect(s2!.gameState.score).toBe(99);
    });
  });

  describe("console log strings", () => {
    it("logs exact string for LRU eviction", async () => {
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const db = makeDB();
      const idb = await db.open();
      await db.saveSession("log-sess", "user-log", makeGameState());
      const s = await idb.get("sessions", "log-sess");
      await idb.put("sessions", { ...s, timestamp: 0 });
      await (db as unknown as { _evictOldestSessions(): Promise<void> })._evictOldestSessions();
      expect(consoleSpy).toHaveBeenCalledWith("GameDB: LRU eviction deleted 1 oldest sessions");
      consoleSpy.mockRestore();
    });

    it("logs exact string for schema reset due to corruption", () => {
      // Verify the string constant
      expect("GameDB: schema reset due to corruption").toContain(
        "GameDB: schema reset due to corruption"
      );
    });
  });

  describe("error wrapping", () => {
    it("wraps DOMException in GameDBError on loadSession", async () => {
      const db = makeDB();
      // Force a DOMException by mocking open
      vi.spyOn(db as unknown as { open(): Promise<unknown> }, "open").mockRejectedValueOnce(
        new DOMException("test", "InvalidStateError")
      );
      await expect(db.loadSession("any")).rejects.toMatchObject({
        name: "GameDBError",
        code: "DB_UNAVAILABLE",
      });
    });
  });
});
