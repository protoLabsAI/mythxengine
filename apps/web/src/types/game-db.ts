/**
 * Immutable game snapshot stored in IndexedDB.
 * All fields required and JSON-serializable.
 */
export interface GameState {
  board: unknown[];
  score: number;
  level: number;
  moves: number;
  startTime: number;
}

/**
 * Wraps GameState with session metadata for persistence.
 * soft-delete via `deleted` flag; always use explicit `deleted !== true` comparison.
 */
export interface Session {
  sessionId: string;
  userId: string;
  gameState: GameState;
  timestamp: number;
  lastSaved: number;
  tabId: string;
  deleted?: boolean;
}

/**
 * User preferences stored per userId.
 * loadPreferences() returns undefined (never empty object/null) when missing.
 * Consumers apply hardcoded defaults client-side.
 */
export interface UserPreferences {
  userId: string;
  soundEnabled: boolean;
  difficulty: "easy" | "normal" | "hard";
  theme: "light" | "dark";
  autoSave: boolean;
}

/**
 * Error codes for GameDBError.
 */
export type GameDBErrorCode =
  | "QUOTA_EXCEEDED"
  | "DB_UNAVAILABLE"
  | "CORRUPTED_SCHEMA"
  | "UNKNOWN";

/**
 * Custom error class for GameDB operations.
 */
export class GameDBError extends Error {
  code: GameDBErrorCode;
  name: "GameDBError" = "GameDBError";

  constructor(code: GameDBErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, GameDBError);
    }
  }
}

/**
 * Configuration for GameDB with defaults applied at construction time.
 */
export interface GameDBConfig {
  dbName: string;
  schemaVersion: number;
  lruEvictionPercentage: number;
  saveDebounceMs: number;
  indexedDBFactory?: IDBFactory;
}

/**
 * Result type for the useGameDB hook.
 */
export interface GameDBHookResult {
  saveGame: (sessionId: string, gameState: GameState) => Promise<void>;
  loadGame: (sessionId: string) => Promise<GameState | null>;
  deleteGame: (sessionId: string) => Promise<void>;
  getSessions: () => Promise<Session[]>;
  savePrefs: (prefs: Partial<UserPreferences>) => Promise<void>;
  loadPrefs: () => Promise<UserPreferences | null>;
  isReady: boolean;
  error: GameDBError | null;
  dbIsAvailable: boolean;
}
