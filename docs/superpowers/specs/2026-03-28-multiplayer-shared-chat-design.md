# Multiplayer Shared Chat — Host Drives, Players Observe + Act

## Problem

When a friend joins a session, they get a separate `useChat` instance that sends "Resume my adventure" and creates a parallel AI conversation. Messages don't sync between clients. The joining player sees a blank chat, not the host's game.

## Solution

**Host-drives pattern:** Only the host's browser runs `useChat` and talks to the AI. Joining players see the same chat (loaded from acts + synced in real-time via WebSocket) but don't have their own AI connection. When it's their turn, they submit actions through the existing turn/player-action system which feeds into the host's conversation.

## Architecture

```
Host Browser                    Server                     Joiner Browser
    |                              |                            |
    |-- useChat (AI connection) -->|                            |
    |<-- AI streams response ------|                            |
    |-- save to acts ------------->|                            |
    |-- emit CHAT_UPDATED ------->|-- WebSocket broadcast ----->|
    |                              |                            |-- re-fetch acts
    |                              |                            |-- render messages
    |                              |                            |
    |                              |-- PLAYER_INPUT_REQUESTED ->|
    |                              |                            |-- show action form
    |                              |<-- submit_player_action ---|
    |                              |                            |
    |<-- inject action as msg -----|                            |
    |-- AI responds to action ---->|                            |
    |<-- streams response ---------|-- WebSocket broadcast ----->|
```

## Changes

### 1. Detect Host vs Joiner

**How to detect:** Check if the current player created the session (GM role) or joined later.

The join flow stores `playerId` in sessionStorage. The session has a `gmPlayerId` field. If `sessionStorage.playerId === session.gmPlayerId`, you're the host. If not, you're a joiner.

For solo sessions (no explicit GM), the first player (session creator) is the host. Check: if `sessionStorage` has no `playerId` for this session, you're the host (legacy solo player).

### 2. Host: Broadcast Chat Updates

In `useGameChat`, after the debounced save to acts completes, emit a `CHAT_MESSAGES_UPDATED` event via a new API endpoint or directly via fetch to trigger a server-side EventBus publish.

**Simpler approach:** The host's browser already saves to `/api/sessions/{id}/acts/active` (POST). Modify that endpoint to emit a `CHAT_MESSAGES_UPDATED` event on the session's EventBus channel after saving. This way the broadcast happens server-side with zero client changes.

### 3. Joiner: Read-Only Chat + WebSocket Sync

Create a new hook `useMultiplayerChat` that:

- Loads messages from acts on mount (GET `/api/sessions/{id}/acts/active`)
- Loads act history (GET `/api/sessions/{id}/acts`)
- Subscribes to `CHAT_MESSAGES_UPDATED` events via EventBus
- On event: re-fetches active act messages and updates local state
- Returns `messages` (read-only) — no `sendMessage`, no `useChat`

The joiner's `SoloSessionContent` renders the same `SoloView` with the same `GameChatMessages` component, but with read-only messages and no chat input bar.

### 4. Joiner: Action Input on Their Turn

The turn system already handles this:

- AI calls `request_player_input(playerId)` → emits `PLAYER_INPUT_REQUESTED`
- Joiner's browser receives event via WebSocket
- Shows action form (already implemented in `GameChatMessages` via `PlayerActionForm`)
- Joiner submits → `submit_player_action` → recorded in session state
- Host's AI picks it up on next tool call loop

**No changes needed here** — the interactive tools (requestPlayerAction, requestSelection, etc.) already work via EventBus + tool output submission. The joiner just needs to be connected to the WebSocket (which they already are via `EventBusProvider`).

### 5. Skip Auto-Start for Joiners

In `SoloSessionContent`, the auto-start effect sends "Start my adventure" or "Resume my adventure" when `messages.length === 0`. For joiners, skip this entirely — they should never trigger the AI.

```typescript
const isHost =
  !sessionStorage.getItem(`session:${sessionId}:playerId`) ||
  sessionStorage.getItem(`session:${sessionId}:isHost`) === "true";

if (isHost && messages.length === 0 && !startMessageSentRef.current) {
  // ... existing auto-start logic
}
```

## What Each Player Experiences

**Host:**

- Creates game, plays normally
- Chat works exactly as today (useChat, streaming, tool calls)
- When AI prompts for another player's turn, host sees "Waiting for [Player]..."
- When player submits action, it appears in chat and AI continues

**Joiner:**

- Opens session → sees full chat history (loaded from acts)
- Chat updates in real-time as host plays
- When it's their turn → action form appears
- Submits action → sees AI respond (via WebSocket sync)
- Between turns → read-only observer of the narrative

## Non-Goals

- Multiple simultaneous AI connections
- Per-player message filtering (GM-only messages)
- Voice/video
- Spectator mode (though it naturally works — just a joiner who never gets a turn)
