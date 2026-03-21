# Local Storage: IndexedDB Game State Persistence

## Overview

Game state and user preferences are persisted client-side using IndexedDB via the [`idb`](https://github.com/jakearchibald/idb) library (v7). This enables offline game session resumption and preference persistence across browser tabs and page reloads.

## Architecture

### Key Files

- `src/types/game-db.ts` — Type definitions (`GameState`, `Session`, `UserPreferences`, `GameDBError`, `GameDBConfig`)
- `src/lib/game-db.ts` — `GameDB` class: non-singleton, lazy-initialized IndexedDB wrapper
- `src/hooks/useGameDB.ts` — React hook for IndexedDB-backed persistence

### Database Schema (v1)

| Store         | Key Path    | Indexes         |
|---------------|-------------|-----------------|
| `sessions`    | `sessionId` | `userId` (non-unique) |
| `preferences` | `userId`    | —               |

## Usage

### React Hook

```typescript
import { useGameDB } from "@/hooks/useGameDB";

function GameComponent({ userId }: { userId: string }) {
  const { saveGame, loadGame, deleteGame, getSessions, savePrefs, loadPrefs, isReady, error, dbIsAvailable } =
    useGameDB(userId);

  // Save game state (debounced 100ms per sessionId)
  const handleSave = () => {
    saveGame(sessionId, { board, score, level, moves, startTime });
  };

  // Load game state
  const handleLoad = async () => {
    const state = await loadGame(sessionId);
    if (state) restoreGame(state);
  };

  // Load preferences (null = not set; apply defaults client-side)
  const handleLoadPrefs = async () => {
    const prefs = await loadPrefs();
    const effective = {
      soundEnabled: true,
      difficulty: "normal",
      theme: "light",
      autoSave: false,
      ...prefs,
    };
    applyPrefs(effective);
  };
}
```

### Direct GameDB (non-React)

```typescript
import { GameDB } from "@/lib/game-db";

const db = new GameDB({ dbName: "gamedb", schemaVersion: 1 });
await db.open();
await db.saveSession(sessionId, userId, gameState);
const session = await db.loadSession(sessionId);
```

## Soft Delete

Sessions are never hard-deleted via `deleteSession()` or `clearAllSessions()`. The `deleted` flag is set to `true`. The check is always `deleted !== true` (not falsy), so values like `0` or `undefined` are treated as active.

To permanently remove records, use direct IndexedDB access or the LRU eviction mechanism.

## LRU Eviction

When a `QuotaExceededError` occurs during save, the oldest `ceil(n * 0.1)` active sessions (10% by default) are hard-deleted, then the save is retried once. Configure the percentage via `lruEvictionPercentage` in `GameDBConfig`.

## Error Handling

All errors are wrapped in `GameDBError` with a `code` field:

| Code               | Meaning                                  |
|--------------------|------------------------------------------|
| `QUOTA_EXCEEDED`   | Storage quota exceeded after eviction    |
| `DB_UNAVAILABLE`   | IndexedDB unavailable (e.g., private browsing) |
| `CORRUPTED_SCHEMA` | Schema corruption detected               |
| `UNKNOWN`          | Unclassified error                       |

The hook's `error` field holds the last `GameDBError`. The `dbIsAvailable` field is `false` when a `DB_UNAVAILABLE` error occurs.

## Multi-Tab Support

Each `GameDB` instance generates a unique 12-character base64 `tabId` stored with each session. This allows identifying which tab last wrote a session.

## Defaults

`loadPrefs()` returns `null` (never an empty object) when no preferences exist. Consumers are responsible for applying hardcoded defaults client-side.

`savePreferences()` merges in order: hardcoded defaults ← existing stored prefs ← provided partial prefs.
