# Service Worker Caching — World Packs

## Architecture Overview

World pack data served from `/api/world-packs/*` GET endpoints is cached in a two-layer client-side store:

1. **HTTP Response Bodies** — stored in the browser's Cache API under the named cache `world-packs-v1`. Raw `Response` objects are stored keyed by an encoded pathname string.
2. **Metadata + Lifecycle** — stored in IndexedDB under the `world-packs-db` database (object store: `world-packs-metadata`). Each entry tracks the cache key, timestamps, access count, and response size.

The service worker intercepts all matching GET requests at the network boundary using a `RegExpRoute` registered with Serwist:

```
/^https?:\/\/[^/]+\/api\/world-packs\//
```

### Request Flow

```
Incoming GET /api/world-packs/*
        │
        ▼
  cache-bust param?
   ├─ yes → skip to Network Fetch
   └─ no  → validateAndRetrieve(metadataKey)
              ├─ cache hit (TTL valid) → return cached Response ✓
              └─ cache miss / expired → Network Fetch
                      │
                      ▼
                cacheFirst.handle()
                  ├─ success (2xx) → inject Cache-Control if absent
                  │                 → fire-and-forget store to both layers
                  │                 → return Response ✓
                  └─ failure / non-2xx
                          │
                          ▼
                  validateAndRetrieve() again (stale fallback)
                    ├─ stale hit → return stale Response (with warning log) ✓
                    └─ no cache  → return 503 Service Unavailable
```

### Components

| File | Role |
|------|------|
| `apps/web/src/app/sw.ts` | Service worker entry point; Serwist setup; route registration; handler logic |
| `apps/web/src/lib/cache/world-packs-cache.ts` | `WorldPacksCacheManager` static class; all IndexedDB and Cache API operations |

## TTL and Staleness

Cached entries have a **30-day TTL** (`2592000000ms` from `createdAt`). After this period:

- `validateAndRetrieve()` will detect the expired entry, delete it from both IndexedDB and the Cache API, and return `null`.
- The next request will fetch fresh data from the network.

**Staleness implication:** If a world pack's content changes on the server, clients will continue serving the old cached version for up to 30 days. To force fresh data immediately, use the cache-bust mechanism below.

## Cache-Bust Mechanism

Append `?cache-bust` (or `?cache-bust=<any-value>`) to any `/api/world-packs/*` request to skip the local cache validation and fetch directly from the network:

```
GET /api/world-packs/my-pack?cache-bust=1
```

A fresh response will be fetched and stored in the cache, replacing the old entry.

## Manual Cache Clearing

From a browser console (or via a debug UI), call:

```javascript
// From service worker context or a client with access to the caches API
const db = await new Promise((resolve, reject) => {
  const req = indexedDB.open('world-packs-db', 1);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const tx = db.transaction('world-packs-metadata', 'readwrite');
tx.objectStore('world-packs-metadata').clear();
await caches.delete('world-packs-v1');
```

Or, if `WorldPacksCacheManager` is accessible in the service worker console:

```javascript
await WorldPacksCacheManager.clearAll();
```

This clears both the IndexedDB metadata store and the `world-packs-v1` Cache API cache. The next request will fetch fresh data from the network.

## Debug Flag

When debugging cache behavior, look for `[WorldPacksCacheManager]` prefixed console messages:

- `[WorldPacksCacheManager] IndexedDB initialized` — DB opened successfully on install
- `[WorldPacksCacheManager] store() skipped: IndexedDB unavailable` — DB not initialized
- `[WorldPacksCache] validateAndRetrieve error: ...` — cache lookup threw an exception
- `[WorldPacksCache] Returning stale cache after network failure for: ...` — serving stale data
- `[WorldPacksCache] Network fetch failed: ...` — network error during fetch

## Monitoring: getStats()

The `WorldPacksCacheManager.getStats()` method returns current cache statistics:

```typescript
const stats = await WorldPacksCacheManager.getStats();
// { count: number; totalSize: number; oldestEntry: number }
```

- `count` — number of cached entries
- `totalSize` — total bytes stored (sum of response body sizes)
- `oldestEntry` — Unix timestamp (ms) of the oldest entry's `createdAt`

## Capacity Enforcement

The cache enforces a maximum of **20 entries**. When a new entry would push the count to 20 or above, `enforceCapacity()` runs as a fire-and-forget operation after each `store()` call. It:

1. Counts all entries in IndexedDB.
2. If count >= 20, fetches all entries and sorts by `accessCount` ascending (with `createdAt` ascending as a tiebreaker).
3. Evicts the least-accessed entry (or oldest if tied) until count < 20.
4. Deletes evicted entries from both IndexedDB and the Cache API.

## Troubleshooting Stale Responses

**Symptom:** Client is receiving outdated world pack data.

**Steps:**
1. Check the network tab — if the request is not reaching the server, the service worker is serving cached data.
2. Add `?cache-bust` to the URL and reload to force a network fetch.
3. If the issue persists, call `WorldPacksCacheManager.clearAll()` from the SW devtools console.
4. Alternatively, use the Cache Storage panel in browser DevTools to inspect and delete entries in `world-packs-v1`.
5. Force-reload with `Ctrl+Shift+R` (or `Cmd+Shift+R` on Mac) to bypass the service worker entirely.

## Operator Runbook

### Deploying content updates

When world pack content changes on the server:

1. The 30-day TTL means existing caches will be stale. Consider including a version or timestamp in the API response for clients to detect changes.
2. For urgent updates: notify users to use `?cache-bust` or provide a UI button that clears the cache.
3. If the API changes breaking the response format, increment the cache name version (e.g., `world-packs-v2`) in `world-packs-cache.ts` to ensure old cached responses are not returned.

### Monitoring cache health

Expose a debug endpoint or admin UI that calls `WorldPacksCacheManager.getStats()` and surfaces:
- How many entries are cached
- Approximate disk usage (`totalSize`)
- Age of the oldest entry (`Date.now() - oldestEntry`)

If `count` is consistently at 19 or 20, eviction is active and the capacity limit is working correctly.

### Clearing all client caches (server-side signaling)

There is no server-push cache invalidation mechanism. If a full cache bust is needed across all clients:

1. Change the cache name from `world-packs-v1` to `world-packs-v2` in `world-packs-cache.ts`.
2. Deploy the updated service worker.
3. On the next service worker activation, the old `world-packs-v1` cache will be orphaned and can be cleaned up via `cleanupOutdatedCaches: true` in the Serwist config (already enabled).
