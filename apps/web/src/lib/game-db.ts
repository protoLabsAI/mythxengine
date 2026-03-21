import { openDB, IDBPDatabase } from "idb";
import {
  GameState,
  Session,
  UserPreferences,
  GameDBError,
  GameDBConfig,
} from "../types/game-db";

const DEFAULT_CONFIG: GameDBConfig = {
  dbName: "gamedb",
  schemaVersion: 1,
  lruEvictionPercentage: 10,
  saveDebounceMs: 100,
};

/**
 * Non-singleton, lazy-initialized IndexedDB wrapper for game state persistence.
 * Constructor does NOT call open(). Call open() before any DB operations.
 */
export class GameDB {
  private _dbInstance: IDBPDatabase | null = null;
  private _isAvailable = true;
  private readonly _tabId: string;
  private readonly _config: GameDBConfig;

  constructor(config: Partial<GameDBConfig> = {}) {
    this._config = { ...DEFAULT_CONFIG, ...config };
    // Generate 12-char base64 tabId once per instance
    const bytes = new Uint8Array(9);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    this._tabId = btoa(String.fromCharCode(...bytes)).substring(0, 12);
  }

  get tabId(): string {
    return this._tabId;
  }

  get isAvailable(): boolean {
    return this._isAvailable;
  }

  /**
   * Opens and caches the IndexedDB connection.
   * Returns cached instance if already open.
   * On corruption: logs, deletes stores best-effort, recreates.
   * On failure: sets _isAvailable=false and throws GameDBError("DB_UNAVAILABLE").
   */
  async open(): Promise<IDBPDatabase> {
    if (this._dbInstance) {
      return this._dbInstance;
    }

    try {
      const db = await openDB(
        this._config.dbName,
        this._config.schemaVersion,
        {
          upgrade(db, oldVersion) {
            try {
              if (oldVersion === 0) {
                // Fresh install
                const sessionsStore = db.createObjectStore("sessions", {
                  keyPath: "sessionId",
                });
                sessionsStore.createIndex("userId", "userId", {
                  unique: false,
                });
                db.createObjectStore("preferences", { keyPath: "userId" });
              }
              // oldVersion > 0: no-op (future migrations go here)
            } catch (err) {
              // Corrupted schema recovery
              console.log("GameDB: schema reset due to corruption");
              try {
                db.deleteObjectStore("sessions");
              } catch {}
              try {
                db.deleteObjectStore("preferences");
              } catch {}
              try {
                const sessionsStore = db.createObjectStore("sessions", {
                  keyPath: "sessionId",
                });
                sessionsStore.createIndex("userId", "userId", {
                  unique: false,
                });
                db.createObjectStore("preferences", { keyPath: "userId" });
              } catch {}
              // Do NOT rethrow
            }
          },
        }
      );
      this._dbInstance = db;
      return db;
    } catch (err) {
      this._isAvailable = false;
      throw new GameDBError(
        "DB_UNAVAILABLE",
        `Failed to open database: ${err}`
      );
    }
  }

  /**
   * Saves a game session. On quota exceeded: evicts oldest 10%, retries once.
   */
  async saveSession(
    sessionId: string,
    userId: string,
    gameState: GameState
  ): Promise<void> {
    if (!sessionId) throw new TypeError("sessionId is required");
    if (!userId) throw new TypeError("userId is required");
    if (!gameState) throw new TypeError("gameState is required");

    const db = await this.open();
    const session: Session = {
      sessionId,
      userId,
      gameState,
      timestamp: Date.now(),
      lastSaved: Date.now(),
      tabId: this._tabId,
      deleted: false,
    };

    try {
      await db.put("sessions", session);
    } catch (err: unknown) {
      const domErr = err as DOMException;
      if (
        domErr?.name === "QuotaExceededError" ||
        (err instanceof DOMException && err.name === "QuotaExceededError")
      ) {
        await this._evictOldestSessions();
        try {
          await db.put("sessions", session);
          console.log(
            "GameDB: Quota exceeded, LRU eviction succeeded, save succeeded"
          );
        } catch {
          throw new GameDBError(
            "QUOTA_EXCEEDED",
            "Storage quota exceeded after eviction"
          );
        }
      } else if (
        domErr?.name === "NotFoundError" ||
        domErr?.name === "InvalidStateError"
      ) {
        throw new GameDBError("DB_UNAVAILABLE", domErr.message);
      } else {
        const anyErr = err as { message?: string };
        throw new GameDBError(
          "UNKNOWN",
          anyErr?.message ?? String(err)
        );
      }
    }
  }

  /**
   * Loads a session by sessionId. Returns undefined if soft-deleted.
   * Throws GameDBError("DB_UNAVAILABLE") on DOMException.
   */
  async loadSession(sessionId: string): Promise<Session | undefined> {
    try {
      const db = await this.open();
      const session = await db.get("sessions", sessionId);
      if (session?.deleted !== true) {
        return session;
      }
      return undefined;
    } catch (err: unknown) {
      if (err instanceof GameDBError) throw err;
      if (err instanceof DOMException) {
        throw new GameDBError("DB_UNAVAILABLE", err.message);
      }
      const anyErr = err as { message?: string };
      throw new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
    }
  }

  /**
   * Soft-deletes a session by setting deleted=true.
   */
  async deleteSession(sessionId: string): Promise<void> {
    const db = await this.open();
    const session = await db.get("sessions", sessionId);
    if (!session) return;
    const updated: Session = {
      ...session,
      deleted: true,
      lastSaved: Date.now(),
    };
    try {
      await db.put("sessions", updated);
    } catch (err: unknown) {
      const domErr = err as DOMException;
      if (
        domErr?.name === "QuotaExceededError" ||
        (err instanceof DOMException && err.name === "QuotaExceededError")
      ) {
        await this._evictOldestSessions();
        try {
          await db.put("sessions", updated);
        } catch {
          throw new GameDBError("QUOTA_EXCEEDED");
        }
      } else if (
        domErr?.name === "NotFoundError" ||
        domErr?.name === "InvalidStateError"
      ) {
        throw new GameDBError("DB_UNAVAILABLE", domErr.message);
      } else {
        const anyErr = err as { message?: string };
        throw new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
      }
    }
  }

  /**
   * Evicts oldest 10% of active (non-deleted) sessions via hard-delete.
   * Private LRU eviction strategy.
   */
  private async _evictOldestSessions(): Promise<void> {
    const db = await this.open();
    const all: Session[] = await db.getAll("sessions");
    const active = all.filter((s) => s.deleted !== true);
    active.sort((a, b) => a.timestamp - b.timestamp); // ascending (oldest first)
    const toDeleteCount = Math.ceil(
      active.length * (this._config.lruEvictionPercentage / 100)
    );
    const toDelete = active.slice(0, toDeleteCount);
    let deleted = 0;
    for (const session of toDelete) {
      try {
        await db.delete("sessions", session.sessionId);
        deleted++;
      } catch (err) {
        console.warn(
          `GameDB: Failed to evict session ${session.sessionId}:`,
          err
        );
      }
    }
    console.log(`GameDB: LRU eviction deleted ${deleted} oldest sessions`);
  }

  /**
   * Saves user preferences, merging with defaults and existing prefs.
   * Merge order: defaults ← existing ← provided.
   */
  async savePreferences(
    userId: string,
    prefs: Partial<UserPreferences>
  ): Promise<void> {
    if (!userId) throw new TypeError("userId is required");
    const db = await this.open();
    const defaults: UserPreferences = {
      userId,
      soundEnabled: true,
      difficulty: "normal",
      theme: "light",
      autoSave: false,
    };
    const existing = await db.get("preferences", userId);
    const merged: UserPreferences = {
      ...defaults,
      ...(existing ?? {}),
      ...prefs,
      userId, // always use the current userId
    };
    await db.put("preferences", merged);
  }

  /**
   * Loads user preferences. Returns undefined if not found.
   * Throws GameDBError("DB_UNAVAILABLE") on DOMException.
   */
  async loadPreferences(userId: string): Promise<UserPreferences | undefined> {
    if (!userId) throw new TypeError("userId is required");
    try {
      const db = await this.open();
      return await db.get("preferences", userId);
    } catch (err: unknown) {
      if (err instanceof GameDBError) throw err;
      if (err instanceof DOMException) {
        throw new GameDBError("DB_UNAVAILABLE", err.message);
      }
      const anyErr = err as { message?: string };
      throw new GameDBError("UNKNOWN", anyErr?.message ?? String(err));
    }
  }

  /**
   * Returns all non-deleted sessions for a user, sorted descending by timestamp.
   */
  async getAllSessions(userId: string): Promise<Session[]> {
    if (!userId) throw new TypeError("userId is required");
    const db = await this.open();
    const index = db.transaction("sessions").store.index("userId");
    const sessions: Session[] = await index.getAll(IDBKeyRange.only(userId));
    return sessions
      .filter((s) => s.deleted !== true)
      .sort((a, b) => b.timestamp - a.timestamp);
  }

  /**
   * Soft-deletes all sessions for a user.
   */
  async clearAllSessions(userId: string): Promise<void> {
    const sessions = await this.getAllSessions(userId);
    await Promise.all(sessions.map((s) => this.deleteSession(s.sessionId)));
  }
}
