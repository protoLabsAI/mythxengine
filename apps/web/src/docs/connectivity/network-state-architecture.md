# Network State Architecture

## Design Principles

1. **Single source of truth** — `navigator.onLine` + browser events are the sole authority for network state. No polling, no server ping.
2. **Zero WebSocket coupling** — the offline banner is driven entirely by the `online`/`offline` browser events, not WebSocket connection state.
3. **SSR-safe** — all browser API access is guarded so the module can be imported on the server without throwing.
4. **Minimal re-renders** — the hook only updates state when `navigator.onLine` actually changes.

## Data Flow

```
navigator.onLine (initial read)
        |
        v
useOnlineStatus() ──── window 'online' event ──┐
        |                                        |──► boolean isOnline
        └──── window 'offline' event ────────────┘
                              |
                              v
                  layout.tsx (isOnline, dismissed state)
                              |
                              v
                    OfflineBanner (isOffline prop)
```

## Why No WebSocket Reconnect Hook

A search of the codebase found no WebSocket client patterns (`new WebSocket`, `WebSocketClient`, `useWebSocket`, `SocketService`, etc.). The application uses HTTP-based APIs and event-bus patterns over server-sent data. Therefore `useOnlineReconnect.ts` was not created.

If WebSocket support is added in the future, reconnection logic should:
1. Call `socket.reconnect()` inside a `useEffect` that watches the `isOnline` boolean from `useOnlineStatus`.
2. Back off with exponential delay to avoid thundering-herd on reconnection.
3. Surface reconnection state via a separate hook (e.g. `useWebSocketStatus`) rather than coupling it to `OfflineBanner`.

## File Map

| File | Purpose |
|------|---------|
| `src/hooks/useOnlineStatus.ts` | Browser network state hook |
| `src/components/ui/offline-banner.tsx` | Dismissible UI banner |
| `src/app/layout.tsx` | Wires hook + banner into the app shell |
| `src/hooks/__tests__/useOnlineStatus.test.tsx` | Unit tests for the hook |
| `src/components/ui/__tests__/offline-banner.test.tsx` | Unit tests for the component |
| `src/__tests__/offline-integration.test.tsx` | Integration tests (hook + component together) |
