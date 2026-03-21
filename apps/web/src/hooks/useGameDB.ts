"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { GameDB } from "../lib/game-db";
import {
  GameState,
  Session,
  UserPreferences,
  GameDBError,
  GameDBConfig,
  GameDBHookResult,
} from "../types/game-db";

/**
 * React hook for IndexedDB-backed game state persistence.
 * Lazy-initializes GameDB on first render.
 * Each sessionId has an independent 100ms debounce timer for saves.
 */
export function useGameDB(
  userId: string | null,
  config?: Partial<GameDBConfig>
): GameDBHookResult {
  const dbRef = useRef<GameDB | null>(null);
  const debouncedSavesRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );
  const isMountedRef = useRef(true);

  const [state, setState] = useState<{
    isReady: boolean;
    error: GameDBError | null;
    dbIsAvailable: boolean;
  }>({
    isReady: false,
    error: null,
    dbIsAvailable: true,
  });

  // Lazy-init dbRef on first render
  if (dbRef.current === null) {
    dbRef.current = new GameDB(config);
  }

  // Initialization effect
  useEffect(() => {
    isMountedRef.current = true;
    const db = dbRef.current!;

    async function init() {
      try {
        await db.open();
        if (isMountedRef.current) {
          setState({ isReady: true, error: null, dbIsAvailable: true });
          console.log("GameDB: Database ready");
        }
      } catch (err: unknown) {
        if (isMountedRef.current) {
          const anyErr = err as { message?: string };
          const gameDBError =
            err instanceof GameDBError
              ? err
              : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
          setState({
            isReady: false,
            error: gameDBError,
            dbIsAvailable: gameDBError.code !== "DB_UNAVAILABLE",
          });
        }
      }
    }

    init();

    return () => {
      isMountedRef.current = false;
    };
  }, []); // empty deps - only run once

  // Cleanup effect: clear all pending debounced saves on unmount
  useEffect(() => {
    return () => {
      debouncedSavesRef.current.forEach((timer) => clearTimeout(timer));
      debouncedSavesRef.current.clear();
    };
  }, []);

  /**
   * Saves game state with 100ms debounce per sessionId.
   * Returns Promise.resolve() immediately (fire-and-forget).
   */
  const saveGame = useCallback(
    (sessionId: string, gameState: GameState): Promise<void> => {
      if (!userId || !state.isReady) return Promise.resolve();

      // Clear any existing timer for this sessionId
      const existing = debouncedSavesRef.current.get(sessionId);
      if (existing !== undefined) {
        clearTimeout(existing);
      }

      // Schedule new debounced save
      const timer = setTimeout(async () => {
        try {
          await dbRef.current!.saveSession(sessionId, userId, gameState);
        } catch (err: unknown) {
          // fire-and-forget; errors logged but not propagated
          const anyErr = err as { message?: string };
          const gameDBError =
            err instanceof GameDBError
              ? err
              : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
          if (isMountedRef.current) {
            setState((prev) => ({ ...prev, error: gameDBError }));
          }
        } finally {
          debouncedSavesRef.current.delete(sessionId);
        }
      }, 100);

      debouncedSavesRef.current.set(sessionId, timer);
      return Promise.resolve();
    },
    [userId, state.isReady]
  );

  /**
   * Loads game state for a session.
   * Returns null if not found or soft-deleted.
   */
  const loadGame = useCallback(
    async (sessionId: string): Promise<GameState | null> => {
      if (!userId || !state.isReady) return null;
      try {
        const session = await dbRef.current!.loadSession(sessionId);
        return session?.gameState ?? null;
      } catch (err: unknown) {
        const anyErr = err as { message?: string };
        const gameDBError =
          err instanceof GameDBError
            ? err
            : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
        if (isMountedRef.current) {
          setState((prev) => ({ ...prev, error: gameDBError }));
        }
        return null;
      }
    },
    [userId, state.isReady]
  );

  /**
   * Soft-deletes a session.
   */
  const deleteGame = useCallback(
    async (sessionId: string): Promise<void> => {
      if (!userId || !state.isReady) return;
      try {
        await dbRef.current!.deleteSession(sessionId);
      } catch (err: unknown) {
        const anyErr = err as { message?: string };
        const gameDBError =
          err instanceof GameDBError
            ? err
            : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
        if (isMountedRef.current) {
          setState((prev) => ({ ...prev, error: gameDBError }));
        }
      }
    },
    [userId, state.isReady]
  );

  /**
   * Returns all active sessions for the current user, sorted descending by timestamp.
   */
  const getSessions = useCallback(async (): Promise<Session[]> => {
    if (!userId || !state.isReady) return [];
    try {
      return await dbRef.current!.getAllSessions(userId);
    } catch (err: unknown) {
      const anyErr = err as { message?: string };
      const gameDBError =
        err instanceof GameDBError
          ? err
          : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
      if (isMountedRef.current) {
        setState((prev) => ({ ...prev, error: gameDBError }));
      }
      return [];
    }
  }, [userId, state.isReady]);

  /**
   * Saves partial user preferences (merged with defaults and existing).
   */
  const savePrefs = useCallback(
    async (prefs: Partial<UserPreferences>): Promise<void> => {
      if (!userId || !state.isReady) return;
      try {
        await dbRef.current!.savePreferences(userId, prefs);
      } catch (err: unknown) {
        const anyErr = err as { message?: string };
        const gameDBError =
          err instanceof GameDBError
            ? err
            : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
        if (isMountedRef.current) {
          setState((prev) => ({ ...prev, error: gameDBError }));
        }
      }
    },
    [userId, state.isReady]
  );

  /**
   * Loads user preferences. Returns null if not found.
   */
  const loadPrefs = useCallback(async (): Promise<UserPreferences | null> => {
    if (!userId || !state.isReady) return null;
    try {
      const prefs = await dbRef.current!.loadPreferences(userId);
      return prefs ?? null;
    } catch (err: unknown) {
      const anyErr = err as { message?: string };
      const gameDBError =
        err instanceof GameDBError
          ? err
          : new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
      if (isMountedRef.current) {
        setState((prev) => ({ ...prev, error: gameDBError }));
      }
      return null;
    }
  }, [userId, state.isReady]);

  return {
    saveGame,
    loadGame,
    deleteGame,
    getSessions,
    savePrefs,
    loadPrefs,
    isReady: state.isReady,
    error: state.error,
    dbIsAvailable: state.dbIsAvailable,
  };
}
