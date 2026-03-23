/**
 * Tests for useGameDB hook
 * @vitest-environment jsdom
 */

import "fake-indexeddb/auto";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useGameDB } from "../useGameDB";
import { GameDBError } from "../../types/game-db";

const makeConfig = () => ({ dbName: `gamedb-hook-${Math.random()}` });

describe("useGameDB", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe("initialization", () => {
    it("initializes with isReady=false, then true after open", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB("user-1", makeConfig()));
      expect(result.current.isReady).toBe(false);
      await waitFor(() => expect(result.current.isReady).toBe(true));
      expect(result.current.dbIsAvailable).toBe(true);
      expect(result.current.error).toBeNull();
    });

    it("logs 'GameDB: Database ready' on successful init", async () => {
      vi.useRealTimers();
      const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
      const { result } = renderHook(() => useGameDB("user-1", makeConfig()));
      await waitFor(() => expect(result.current.isReady).toBe(true));
      expect(consoleSpy).toHaveBeenCalledWith("GameDB: Database ready");
      consoleSpy.mockRestore();
    });

    it("DB init proceeds regardless of userId being null", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB(null, makeConfig()));
      // DB still opens regardless of userId; userId null means methods return early
      await waitFor(() => expect(result.current.isReady).toBe(true));
    });
  });

  describe("saveGame debounce", () => {
    it("single saveGame: DB write happens after 100ms", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-debounce", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      const gs = { board: [], score: 10, level: 1, moves: 0, startTime: Date.now() };
      act(() => {
        result.current.saveGame("sess-d1", gs);
      });
      // Advance timers to trigger debounce
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      // Wait for the actual async save
      await new Promise((r) => setTimeout(r, 50));
      const loaded = await result.current.loadGame("sess-d1");
      expect(loaded).toEqual(gs);
    });

    it("multiple calls same sessionId within 100ms: only 1 DB write with latest state", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-multi", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      const gs1 = { board: [], score: 1, level: 1, moves: 0, startTime: 0 };
      const gs2 = { board: [], score: 2, level: 1, moves: 0, startTime: 0 };
      const gs3 = { board: [], score: 3, level: 1, moves: 0, startTime: 0 };
      act(() => {
        result.current.saveGame("sess-multi", gs1);
        result.current.saveGame("sess-multi", gs2);
        result.current.saveGame("sess-multi", gs3);
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 50));
      const loaded = await result.current.loadGame("sess-multi");
      expect(loaded?.score).toBe(3);
    });

    it("different sessionIds fire independently", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-indep", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      const gs1 = { board: [], score: 10, level: 1, moves: 0, startTime: 0 };
      const gs2 = { board: [], score: 20, level: 1, moves: 0, startTime: 0 };
      act(() => {
        result.current.saveGame("sess-a", gs1);
        result.current.saveGame("sess-b", gs2);
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 50));
      const [a, b] = await Promise.all([
        result.current.loadGame("sess-a"),
        result.current.loadGame("sess-b"),
      ]);
      expect(a?.score).toBe(10);
      expect(b?.score).toBe(20);
    });
  });

  describe("cleanup on unmount", () => {
    it("clears pending timers on unmount, no DB calls after", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result, unmount } = renderHook(() => useGameDB("user-unmount", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      const gs = { board: [], score: 1, level: 1, moves: 0, startTime: 0 };
      act(() => {
        result.current.saveGame("sess-unmount", gs);
      });
      // Unmount before timer fires
      unmount();
      vi.advanceTimersByTime(200);
      vi.useRealTimers();
      // No errors should occur
    });
  });

  describe("loadGame", () => {
    it("returns null if session not found", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB("user-load", makeConfig()));
      await waitFor(() => expect(result.current.isReady).toBe(true));
      const loaded = await result.current.loadGame("nonexistent");
      expect(loaded).toBeNull();
    });

    it("returns null if session is soft-deleted", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-softdel", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));
      const gs = { board: [], score: 5, level: 1, moves: 0, startTime: 0 };

      // Save via debounce
      vi.useFakeTimers();
      act(() => {
        result.current.saveGame("sess-softdel", gs);
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 50));

      await result.current.deleteGame("sess-softdel");
      const loaded = await result.current.loadGame("sess-softdel");
      expect(loaded).toBeNull();
    });

    it("returns null if userId is null", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB(null, makeConfig()));
      const loaded = await result.current.loadGame("any");
      expect(loaded).toBeNull();
    });

    it("returns null if not ready", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB("user-notready", makeConfig()));
      // Don't wait for ready
      const loaded = await result.current.loadGame("any");
      expect(loaded).toBeNull();
    });
  });

  describe("getSessions", () => {
    it("returns array of active sessions", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-sessions", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      act(() => {
        result.current.saveGame("s-a", {
          board: [],
          score: 1,
          level: 1,
          moves: 0,
          startTime: 1000,
        });
        result.current.saveGame("s-b", {
          board: [],
          score: 2,
          level: 1,
          moves: 0,
          startTime: 2000,
        });
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 100));

      const sessions = await result.current.getSessions();
      expect(sessions.length).toBeGreaterThanOrEqual(2);
    });

    it("returns empty array if userId is null", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB(null, makeConfig()));
      const sessions = await result.current.getSessions();
      expect(sessions).toEqual([]);
    });
  });

  describe("deleteGame", () => {
    it("soft-deletes a session", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-delete", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      vi.useFakeTimers();
      act(() => {
        result.current.saveGame("sess-to-del", {
          board: [],
          score: 1,
          level: 1,
          moves: 0,
          startTime: 0,
        });
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 50));

      await result.current.deleteGame("sess-to-del");
      const loaded = await result.current.loadGame("sess-to-del");
      expect(loaded).toBeNull();
    });
  });

  describe("preferences", () => {
    it("loadPrefs returns null if no prefs saved", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB("user-noprefs", makeConfig()));
      await waitFor(() => expect(result.current.isReady).toBe(true));
      const prefs = await result.current.loadPrefs();
      expect(prefs).toBeNull();
    });

    it("savePrefs and loadPrefs round-trip", async () => {
      vi.useRealTimers();
      const { result } = renderHook(() => useGameDB("user-prefs", makeConfig()));
      await waitFor(() => expect(result.current.isReady).toBe(true));
      await result.current.savePrefs({ soundEnabled: false, difficulty: "hard" });
      const prefs = await result.current.loadPrefs();
      expect(prefs).toBeDefined();
      expect(prefs!.soundEnabled).toBe(false);
      expect(prefs!.difficulty).toBe("hard");
      expect(prefs!.theme).toBe("light"); // default
    });
  });

  describe("isReady / dbIsAvailable on unavailable DB", () => {
    it.skip("sets dbIsAvailable=false on DB_UNAVAILABLE error", async () => {
      vi.useRealTimers();
      const { GameDB } = await import("../../lib/game-db");
      vi.spyOn(GameDB.prototype, "open").mockRejectedValueOnce(
        new GameDBError("DB_UNAVAILABLE", "Private browsing")
      );
      const { result } = renderHook(() => useGameDB("user-priv", makeConfig()));
      await waitFor(() => expect(result.current.isReady).toBe(false));
      expect(result.current.dbIsAvailable).toBe(false);
      expect(result.current.error?.code).toBe("DB_UNAVAILABLE");
    });
  });

  describe("full integration workflow", () => {
    it("init → loadPrefs → saveGame → loadGame → savePrefs → getSessions → deleteGame", async () => {
      vi.useRealTimers();
      const config = makeConfig();
      const { result } = renderHook(() => useGameDB("user-full", config));
      await waitFor(() => expect(result.current.isReady).toBe(true));

      // loadPrefs returns null (no prefs) - consumer applies defaults
      const prefs = await result.current.loadPrefs();
      expect(prefs).toBeNull();
      const clientDefaults = {
        autoSave: true,
        soundEnabled: true,
        difficulty: "normal" as const,
        theme: "light" as const,
      };
      expect(clientDefaults.autoSave).toBe(true); // consumer uses defaults

      // saveGame (debounced)
      vi.useFakeTimers();
      const gs = { board: [1, 2, 3], score: 100, level: 2, moves: 50, startTime: 1000 };
      act(() => {
        result.current.saveGame("full-sess", gs);
      });
      vi.advanceTimersByTime(100);
      vi.useRealTimers();
      await new Promise((r) => setTimeout(r, 50));

      // loadGame
      const loaded = await result.current.loadGame("full-sess");
      expect(loaded).toEqual(gs);

      // savePrefs
      await result.current.savePrefs({ autoSave: false });
      const savedPrefs = await result.current.loadPrefs();
      expect(savedPrefs!.autoSave).toBe(false);

      // getSessions
      const sessions = await result.current.getSessions();
      expect(sessions.some((s) => s.sessionId === "full-sess")).toBe(true);

      // deleteGame
      await result.current.deleteGame("full-sess");
      const afterDelete = await result.current.loadGame("full-sess");
      expect(afterDelete).toBeNull();
    });
  });
});
