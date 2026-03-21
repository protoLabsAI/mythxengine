# Offline Detection

## Overview

The offline detection feature uses the browser's `navigator.onLine` property and the `online`/`offline` window events to track network connectivity in real time.

## Hook: `useOnlineStatus`

**Location:** `src/hooks/useOnlineStatus.ts`

Returns a `boolean` that is `true` when the device has network access and `false` when offline.

### Usage

```tsx
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

function MyComponent() {
  const isOnline = useOnlineStatus()
  return <span>{isOnline ? 'Connected' : 'Offline'}</span>
}
```

### Behaviour

- Defaults to `true` on initial render (SSR-safe; `navigator` may be undefined during server rendering).
- Syncs with `navigator.onLine` inside `useEffect` to avoid hydration mismatches.
- Attaches event listeners for `online` and `offline` window events.
- Cleans up listeners on unmount; uses an internal `mountedRef` guard to prevent state updates after unmount.

### SSR Safety

The hook reads `navigator.onLine` inside a try/catch so it does not throw in environments where `navigator` is unavailable (e.g. Node.js during SSR or test environments).

## How It Integrates with the App Shell

`apps/web/src/app/layout.tsx` calls `useOnlineStatus()` and passes the result to `OfflineBanner`. When the user loses connectivity the banner appears automatically; when connectivity is restored the banner disappears.
