# Offline Support

## Overview

The application supports offline usage through a combination of:

1. **Service Worker caching** (via Serwist/Workbox) — caches static assets and API responses
2. **IndexedDB persistence** (`GameDB` / `useGameDB`) — persists game state and preferences locally
3. **Online status detection** (`useOnlineStatus`) — detects connectivity changes and surfaces reconnection UI

## IndexedDB for Offline Game Resumption

When a user loses connectivity mid-game, the `useGameDB` hook ensures game state is saved locally. On reconnection or page reload, the saved session can be resumed.

### Offline Save Flow

```
User plays game
  → saveGame(sessionId, gameState)  [debounced 100ms]
    → GameDB.saveSession()
      → IndexedDB "sessions" store
```

### Offline Resume Flow

```
Page loads (possibly offline)
  → useGameDB initializes
  → isReady: true (IndexedDB is local, works offline)
  → loadGame(sessionId) or getSessions()
  → Restore game state from IndexedDB
```

### Behavior When IndexedDB Is Unavailable

Some browsers disable IndexedDB in private/incognito mode. When `DB_UNAVAILABLE` is returned:

- `dbIsAvailable` is `false`
- `isReady` is `false`
- All methods return early (`null`, `[]`, or no-op)
- The application should fall back to in-memory state only

```typescript
const { isReady, dbIsAvailable, error } = useGameDB(userId);

if (!dbIsAvailable) {
  // Show warning: "Game progress will not be saved in this mode"
}
```

## Online Status Detection

```typescript
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

function App() {
  const { isOnline } = useOnlineStatus();
  return isOnline ? <GameUI /> : <OfflineBanner />;
}
```

## Service Worker Caching

Static assets, Next.js pages, and API routes are cached by the Serwist service worker registered at `/sw.js`. See `next.config.ts` for the Serwist configuration and cache strategies.

## Coordinating Offline State

For full offline resilience:

1. Service worker serves cached pages/assets when offline
2. `useGameDB` persists game state in IndexedDB (available offline)
3. `useOnlineStatus` triggers sync when connectivity is restored
4. On reconnection, queue any pending server-side saves

## Known Limitations

- IndexedDB is not available in some private browsing modes — fall back to in-memory state
- LRU eviction silently hard-deletes oldest 10% of sessions on quota overflow
- Multi-tab writes use `tabId` for identification but do not implement last-write-wins conflict resolution — the last `put()` wins
