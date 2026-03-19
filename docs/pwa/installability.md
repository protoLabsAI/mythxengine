# PWA Installability: Service Worker Registration

## 1. Overview

Minimal Service Worker registration enables PWA install prompts on Chrome, Edge, and Opera desktop browsers.

This implementation is intentionally minimal: it implements only three lifecycle event handlers (`install`, `activate`, `fetch`) and does not implement caching, offline fallback pages, background sync, or push notifications. The reduced surface area simplifies maintenance and testing.

### Browser Support

| Browser    | Version | Status          |
|------------|---------|-----------------|
| Chrome     | ≥42     | ✓ Install prompt|
| Edge       | ≥79     | ✓ Install prompt|
| Opera      | ≥29     | ✓ Install prompt|
| Safari     | All     | ✗ "Add to Home Screen" only, no Web API install |
| Firefox    | All     | ✗ No install UI  |
| IE         | All     | ✗ No SW support |

## 2. Architecture & Components

Three integrated systems work together to enable PWA installation:

1. **Service Worker file at `/sw.js`** — static file served from web root; handles lifecycle events (`install`, `activate`, `fetch`)
2. **Registration code in layout.tsx or ServiceWorkerRegister.tsx** — client-side React hook with SSR guards; calls `navigator.serviceWorker.register()`
3. **Web App Manifest at `/manifest.json`** — JSON file served from web root; contains metadata for browser install UI (`name`, `icons`, `display`, `start_url`, `theme_color`, `background_color`)

### Sequence Diagram

```
Browser navigates to app URL
    ↓
Downloads /manifest.json from server (cached by browser)
    ↓
Renders page; executes JavaScript (layout.tsx or ServiceWorkerRegister.tsx)
    ↓
JavaScript calls: navigator.serviceWorker.register('/sw.js', { scope: '/' })
    ↓
Browser downloads /sw.js (not cached on first visit)
    ↓
Browser parses and executes /sw.js (synchronous)
    ↓
Service Worker 'install' event fires → self.skipWaiting() → skips waiting period
    ↓
Service Worker 'activate' event fires → event.waitUntil(self.clients.claim()) → immediate activation
    ↓
Browser validates manifest: checks name length ≥12, display is valid value, icons array present and files exist
    ↓
Heuristic check: ≥30 seconds elapsed since first visit OR second visit within 7 days
    ↓
Browser shows install prompt in native UI (Chrome/Edge/Opera only; Safari/Firefox omit)
    ↓
User clicks "Install" → PWA installed to home screen / applications menu / start menu
```

## 3. Installation Flow (user perspective)

1. User navigates to app URL in Chrome, Edge, or Opera on desktop
2. Page loads; browser downloads and parses `/sw.js`
3. Service Worker `install` event fires → `self.skipWaiting()` called → lifecycle advances immediately
4. Service Worker `activate` event fires → `self.clients.claim()` called → SW controls current page
5. Browser loads and validates `/manifest.json`: confirms `name` ≥12 chars, `display` is valid enum, `icons` array non-empty with file paths
6. Browser applies install heuristics: waits ≥30 seconds OR user visits app again within 7 days
7. Browser displays install prompt in native UI (address bar badge, menu, or modal—browser-specific)
8. User clicks "Install" button → browser installs PWA to home screen (desktop) or applications menu (Windows Start Menu, macOS Launchpad)
9. User launches app from home screen → opens in standalone window (no browser UI)

## 4. Prerequisites Checklist

- [ ] Web App Manifest exists at `apps/web/public/manifest.json` (valid JSON syntax verified with `jq`)
- [ ] Manifest `name` field ≥12 characters string
- [ ] Manifest `display` field is one of: `standalone`, `minimal-ui`, `fullscreen`, `browser`
- [ ] Manifest `start_url` field is present and non-empty string
- [ ] Manifest `theme_color` field is valid hex color (format `#RRGGBB`)
- [ ] Manifest `background_color` field is valid hex color (format `#RRGGBB`)
- [ ] Manifest `icons` array has ≥1 object with `src`, `sizes`, `type` properties
- [ ] All icon file paths in manifest exist in `apps/web/public/` directory
- [ ] Manifest linked in layout head: `<link rel="manifest" href="/manifest.json" />`
- [ ] Production domain uses HTTPS (localhost HTTP allowed for development)
- [ ] Service Worker file syntactically valid (verified with `node -c`)

## 5. Implementation Details

### Service Worker (`apps/web/public/sw.js`)

```javascript
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Minimal fetch handler: required for activation, no request interception
});
```

- **Lines 1-3**: Install event listener → `self.skipWaiting()` skips waiting period, allows immediate activation
- **Lines 4-7**: Activate event listener → `event.waitUntil(self.clients.claim())` claims all tabs immediately
- **Lines 8-10**: Fetch event listener → empty handler required for activation; browsers reject SW without fetch listener

### Registration Code

**Server Component variant (`ServiceWorkerRegister.tsx`):**

```typescript
'use client';

import { useEffect } from 'react';

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    }
  }, []);

  return null;
}
```

**Client Component variant (inline in layout.tsx):**

```typescript
useEffect(() => {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
  }
}, []);
```

### Guard Explanations

- **Guard 1 (`typeof navigator !== 'undefined'`)**: Prevents `ReferenceError` during server-side rendering in Node.js; `navigator` object does not exist on server, only in browser; check must be first condition to avoid error before evaluating second condition
- **Guard 2 (`'serviceWorker' in navigator`)**: Prevents `TypeError` on Safari <11.1, IE 11, and incognito/private browsing; in these environments, `navigator.serviceWorker` is undefined; `in` operator safely checks property existence without throwing
- **`scope: '/'`**: Scope cannot be narrower than registration path; narrower scope like `{ scope: '/app' }` will not enable install prompt on routes outside scope (e.g., home at `/`); app must use `'/'` to cover all routes
- **Empty catch block (`.catch(() => {})`)**: Intentional fire-and-forget pattern; suppresses errors from: 404 Not Found (missing `/sw.js`), network timeout, HTTPS violation (HTTP registration on non-localhost), CSP block (content-security-policy disables worker-src), or browser disabling API in private mode; no logging, no error handling, no conditional logic — all errors silently ignored
- **Dependency array `[]`**: Empty array ensures hook runs once at component mount, never re-runs on state changes or props changes; prevents multiple registration attempts that would log redundancy warnings

## 6. Deployment Checklist

- [ ] Build succeeds without errors:
  ```bash
  npm run build
  # Expect: exit code 0, message "exported successfully" or similar
  ```
- [ ] Service Worker file exists in production bundle:
  - Next.js: `test -f .next/public/sw.js` (exit code 0)
  - Vite: `test -f dist/sw.js` (exit code 0)
  - Custom build: verify `/sw.js` exists at web root in build output directory
- [ ] MIME type correct in production:
  ```bash
  curl -I https://yourdomain.com/sw.js | grep -i content-type
  # Expect: header contains "application/javascript" (NOT "text/html" or "text/plain")
  ```
- [ ] CSP header (if present) allows Service Workers:
  ```bash
  curl -I https://yourdomain.com | grep -i content-security-policy
  # Expect: header absent OR header contains "worker-src 'self'" (NOT "worker-src 'none'")
  ```
- [ ] Manifest linked in rendered HTML:
  ```bash
  curl https://yourdomain.com | grep -o 'link rel="manifest"'
  # Expect: output contains "link rel="manifest""
  ```
- [ ] HTTPS enforced in production (non-localhost):
  ```bash
  curl -I https://yourdomain.com | head -1
  # Expect: status 200 or 301 redirect (NOT 404, NOT HTTP error)
  ```
- [ ] Manifest valid on deployment:
  ```bash
  curl https://yourdomain.com/manifest.json | jq .
  # Expect: exit code 0, JSON output with all required fields
  ```
- [ ] Console clean in browser (manual verification):
  - Open DevTools (F12) → Console tab
  - Reload page (Ctrl+R or Cmd+R)
  - Verify: zero "failed to fetch" or "404" messages for `/sw.js`, zero CSP warnings, zero "SecurityError" messages

## 7. Error Scenarios & Troubleshooting

| Issue | Symptom | Root Cause | Resolution |
|-------|---------|-----------|------------|
| Service Worker registration fails | DevTools Application → Service Workers panel empty; console shows "Failed to load resource: the server responded with a status of 404 (Not Found)" for `/sw.js` | Build did not copy `sw.js` to output directory; file missing from production bundle | Verify build process includes `public/` directory. For Next.js: confirm `.next/public/sw.js` exists. For Vite: confirm `dist/sw.js` exists. Rebuild and deploy. |
| SW shows "Activated and running" but install prompt never appears | DevTools Application → Service Workers shows active SW; DevTools Manifest tab loads manifest; console clean | Manifest `name` <12 characters OR `display` field invalid OR icon files missing | Run `jq . < manifest.json` to inspect. Verify: `name` length ≥12, `display` in [standalone, minimal-ui, fullscreen, browser], all icon file paths exist in `public/` directory. Update manifest, rebuild, clear browser storage, reload. |
| SW shows "Installing" status indefinitely (≥30 seconds) | DevTools Application → Service Workers shows "Installing" state, never advances to "Activated" | Browser stuck in `install` event; likely `self.skipWaiting()` not executing OR registration code runs multiple times | Check that dependency array is `[]` (not `[someVar]` or missing brackets). Verify only one registration code path exists (Client Component XOR Server Component). Search codebase for additional `serviceWorker.register()` calls. Rebuild, clear browser storage, reload. |
| Multiple SW entries in DevTools; one shows "Redundant" | DevTools Application → Service Workers lists 2+ entries; one marked "Redundant" | Old SW registration still active OR scope conflict from multiple registration calls | DevTools Application → Service Workers → click each entry → "Unregister". Rebuild project. Clear browser storage: Settings → Advanced → Clear browsing data (check "Cookies and other site data", "Cached images and files"). Reload page. Verify only 1 entry shows "Activated and running". |
| Incognito/Private browsing: SW registration silently fails | Promise catches error; no console output | Browser disables Service Worker API in private mode (security/privacy feature) | No resolution needed; this is expected behavior. `.catch(() => {})` suppresses the error correctly. In private mode, users cannot install PWAs. |
| Install prompt shows but installation fails with browser error | Native browser modal appears on click, shows error message (varies by browser) | Icon files in manifest paths do not exist OR have incorrect MIME type | Verify each `icons[].src` file path. For example, if manifest specifies `"icons/192.png"`, confirm file exists at `apps/web/public/icons/192.png`. Check file is actual PNG (not text file). Verify file MIME type is `image/png`. Update manifest if paths incorrect. Rebuild. Clear browser storage. Reload and retry. |

## 8. Future Extensions

The following enhancements are possible but NOT implemented in this minimal version:

- Cache-first or Network-first caching strategy (requires Cache API; use Workbox library)
- Offline fallback page (serve static page from cache when network unavailable)
- Background Sync API (queue form submissions; retry when connection restored)
- Periodic Background Sync (refresh data on schedule; does not require user interaction)
- Update notification to user (alert when new SW version available; prompt reload)
- Precache manifest (Workbox webpack plugin or Vite plugin to automatically precache assets)
- Push notifications (requires push service, notification permission, Web Push Protocol)
- App shortcuts (manifest `shortcuts` array for quick actions from home screen)

## 9. References

- [MDN: Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)
- [Web Dev: PWA Installability](https://web.dev/install-criteria/)
- [Web Dev: PWA Checklist](https://web.dev/pwa-checklist/)
- [W3C: Web App Manifest Specification](https://www.w3.org/TR/appmanifest/)
- [MDN: Web App Manifest](https://developer.mozilla.org/en-US/docs/Web/Manifest)
- [Chrome Developers: PWA Install Prompt](https://developer.chrome.com/docs/web-platform/app-install-prompts/)
- [MDN: ServiceWorkerContainer.register()](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register)
