# Offline-First Architecture

## Overview

`apps/web` uses **Serwist v10** (`@serwist/next`) as a precaching service worker library. The Serwist Next.js plugin integrates with the webpack build pipeline to:

1. Compile `src/app/sw.ts` into a production-ready `public/sw.js`
2. Inject a precache manifest (127+ static assets) directly into `sw.js`
3. Auto-register the service worker via a script injected into every page

**Offline-first philosophy:** Static assets and previously-visited pages are served from the Cache API with zero network round-trips. Dynamic API routes and admin functionality intentionally require network access and will fail gracefully when offline.

## Caching Strategies

| URL Pattern                                      | Strategy             | TTL     | Purpose            | Offline Behavior                                       |
| ------------------------------------------------ | -------------------- | ------- | ------------------ | ------------------------------------------------------ |
| `.*\.(js\|css)$`                                 | NetworkFirst         | 30 days | JS/CSS bundles     | Falls back to cache if network unavailable             |
| `\.html$`                                        | StaleWhileRevalidate | 7 days  | HTML pages         | Serves stale cached version, revalidates in background |
| `fonts\/.*\.(woff2?\|ttf)$`                      | CacheFirst           | 1 year  | Web fonts          | Served from cache; network only if not cached          |
| `api/(chat\|plain-chat\|generate\|admin)\|admin` | NetworkOnly          | None    | API + admin routes | Fails with TypeError (intentional)                     |

## Bypass Routes (NetworkOnly)

The following routes require network connectivity and will throw a `TypeError` when offline:

- `/api/chat` — AI chat streaming
- `/api/plain-chat` — Plain chat
- `/api/generate` — World/content generation
- `/api/admin` — Admin API
- `/admin` — Payload CMS admin panel

This is intentional. Serving stale LLM responses or admin mutations from cache would produce incorrect behavior.

## Offline Behavior

**Loads from cache (offline-capable):**

- Static JS/CSS chunks (`/_next/static/`)
- Self-hosted pixel fonts (Press Start 2P, VT323)
- Static HTML pages previously visited
- The app shell (layout, navigation, UI components)

**Fails when offline:**

- All `/api/` AI and generation routes
- Payload CMS admin panel
- Any page that requires live data not yet cached

## Cache Updates and Invalidation

Serwist uses a **hash-based precache system**:

- Each precache entry has a `revision` field (content hash or `null` for versioned URLs)
- When a new build deploys, the service worker receives updated hashes
- `cleanupOutdatedCaches()` (called on `activate`) removes caches from previous service worker versions
- The `skipWaiting: true` + `clientsClaim: true` flags ensure immediate activation

Cache update flow:

1. User visits the app, new SW is detected
2. `skipWaiting: true` activates the new SW immediately
3. `clientsClaim: true` claims all open tabs
4. Old precache entries are purged via `cleanupOutdatedCaches()`
5. New assets are precached in the background

## Development Workflow

### Build Process

The service worker is only generated during production builds:

```bash
pnpm --filter @mythxengine/web build
# Output: public/sw.js (compiled from src/app/sw.ts)
```

### Inspecting the Service Worker in DevTools

1. Open Chrome DevTools → Application tab
2. Navigate to **Service Workers** section
3. The registered SW at `/sw.js` with scope `/` should appear
4. Use **Cache Storage** to inspect precached entries

### Simulating Offline

1. DevTools → Network tab → check **Offline**
2. Navigate to a previously-visited page — it should load from cache
3. Attempt an API call — it will fail with a network error (expected)

### Updating the Service Worker

After making changes to `src/app/sw.ts`:

1. Run `pnpm --filter @mythxengine/web build`
2. The new `public/sw.js` will be served
3. Active SW instances will update on next page reload
