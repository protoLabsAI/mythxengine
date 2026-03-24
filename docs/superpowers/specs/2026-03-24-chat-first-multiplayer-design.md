# Chat-First Multiplayer Experience

**Date:** 2026-03-24
**Status:** Approved
**Approach:** Wire multiplayer into existing chat UI

## Overview

All multiplayer features integrate into the existing chat-first UI. Party member actions appear as styled chat bubbles. Turn state overlays the chat. No routing changes needed — the session page gains multiplayer capabilities when multiple players are present.

## Architecture

The infrastructure is already built: WebSocket pub/sub, event bus with role-based routing, turn coordination tools (8 tools), session join/auth, player management. This project is a **UI wiring pass** connecting existing backend systems to the chat interface.

```
Agent (LangGraph)
  ├── calls turn tools (request_player_input, submit_ai_player_action)
  ├── emits events via EventBus
  └── continues narrative after player/AI actions

WebSocket Server (existing)
  ├── routes events by role (GM, player, shared)
  └── forwards to connected clients

Chat UI (GameChatMessages.tsx)
  ├── renders PLAYER_ACTION_SUBMITTED as PC speech bubbles
  ├── renders PLAYER_INPUT_REQUESTED as inline action forms
  ├── shows turn indicator when turns are active
  └── shows presence dots for connected players
```

## Features

### F1: PC Speech Bubbles

**What:** When any player (human or AI) submits an action, it appears as a dialogue bubble in the chat — same style as NPC dialogue but with left/right portrait positioning.

**How:**

- Subscribe to `PLAYER_ACTION_SUBMITTED` events in `GameChatMessages` via `useGameStateSync`
- Render as `DialogueBox` with:
  - Player's character name as speaker
  - Character portrait (from session state)
  - `portraitSide="left"` (mirroring NPC's `"right"`)
  - Border color: `var(--primary)` to distinguish from NPC `var(--accent)`
- AI companion bubbles get a subtle badge/indicator (e.g., "AI" chip)
- Events arrive via WebSocket so all connected clients see them

**Files:**

- `apps/web/src/components/chat/GameChatMessages.tsx` — add event subscription + bubble rendering
- `apps/web/src/components/fantasy/DialogueBox.tsx` — already supports `portraitSide`, no changes needed

### F2: Turn Indicator

**What:** When turn-based play is active, a compact bar shows whose turn it is, the round number, and the turn order.

**How:**

- New `TurnIndicator` component
- Consumes `TurnSnapshot` from game state (already built in `apps/web/src/server/game-loop/turns.ts`)
- Subscribe to turn events via EventBus: `TURN_STARTED`, `TURN_ADVANCED`, `TURNS_ENDED`
- Display: active player name highlighted, round counter, "Waiting for [name]..." when human player's input is pending
- Positioned above the chat input area (sticky)
- Collapses/hides when turns are not active

**Files:**

- `apps/web/src/components/game/TurnIndicator.tsx` — new component
- `apps/web/src/hooks/use-game-state-sync.ts` — ensure turn events are handled
- `apps/web/src/components/chat/GameChat.tsx` — integrate TurnIndicator above input

### F3: Player Input Request Flow

**What:** When the agent calls `request_player_input` for the current player, an inline action form appears in the chat asking them to act.

**How:**

- Subscribe to `PLAYER_INPUT_REQUESTED` events
- When the event targets the current player (match by `playerId` from session storage):
  - Render `PlayerActionForm` inline in the chat stream
  - Show the prompt text and any preset choices from the event payload
  - On submit, call `submit_player_action` via API and emit `PLAYER_ACTION_SUBMITTED`
- When the event targets another player:
  - Show a "Waiting for [name] to act..." indicator
- The form auto-dismisses after submission

**Files:**

- `apps/web/src/components/chat/GameChatMessages.tsx` — render input request inline
- `apps/web/src/components/interrupts/forms/PlayerActionForm.tsx` — already built, wire to events
- `apps/web/src/app/api/sessions/[sessionId]/action/route.ts` — new API route for player action submission

### F4: Presence Indicators

**What:** Show which players are connected to the session with online/idle/offline status dots.

**How:**

- `PresenceIndicator` component already built at `apps/web/src/components/multiplayer/PresenceIndicator.tsx`
- Integrate into `ChatHeader` component (session info bar above chat)
- Show player name + status dot for each connected player
- Track presence via WebSocket connection/disconnection events
- Compact: just dots + names, expandable on tap for character details

**Files:**

- `apps/web/src/components/chat/ChatHeader.tsx` — integrate PresenceIndicator
- `apps/web/src/hooks/use-player-presence.ts` — new hook tracking connected players from WebSocket events

### F5: AI Companion Action Display

**What:** When the agent decides an AI companion's action (via `submit_ai_player_action`), it's surfaced in the chat as a distinct companion bubble.

**How:**

- This is a subset of F1 (PC Speech Bubbles) — AI companion actions arrive as `PLAYER_ACTION_SUBMITTED` events with `isAI: true`
- The DialogueBox gets an "AI" indicator badge (small chip next to character name)
- AI reasoning (optional field from `submit_ai_player_action`) shown as italicized subtext below the action
- Companion actions are visually distinct: slightly muted border or opacity to differentiate from human player actions

**Files:**

- Same as F1 — no separate component needed, just conditional styling

### F6: Multi-Player Chat Input

**What:** The chat input needs to be aware of turn state — disable when it's not the player's turn, enable when it is.

**How:**

- When turns are active and it's NOT the current player's turn: disable input, show "[name]'s turn" placeholder
- When turns are active and it IS the current player's turn: enable input, show "Your turn — what do you do?" placeholder
- When turns are not active (free-form play): input always enabled (existing behavior)
- The `requestPlayerAction` interactive tool (existing) still works as an explicit prompt; this is the ambient state

**Files:**

- `apps/web/src/components/chat/GameChat.tsx` — conditional input state based on turn snapshot

## Dependencies

```
F1 (PC Speech Bubbles) — no deps, foundational
F2 (Turn Indicator) — no deps
F3 (Player Input Request) — depends on F1 (uses same bubble rendering)
F4 (Presence Indicators) — no deps
F5 (AI Companion Display) — depends on F1 (subset)
F6 (Multi-Player Chat Input) — depends on F2 (needs turn state)
```

Parallel tracks:

- Track A: F1 → F3, F5
- Track B: F2 → F6
- Track C: F4 (independent)

## Non-Goals

- Mobile-optimized layouts (follow-up project)
- GameLoopView integration (not needed for chat-first)
- Voice chat or audio
- Spectator mode
- Session migration or reconnection recovery (WebSocket already has reconnect)
- New backend tools (all 8 turn tools + player tools already exist)

## Testing

Each feature should verify:

1. Single-player mode: no regressions, multiplayer UI hidden when solo
2. Two-player mode (human + AI): companion actions render, turns work
3. WebSocket events: correct routing, deduplication, reconnect recovery
4. Build passes: `pnpm build` clean, no type errors

## Success Criteria

A player can:

1. Start a session with an AI companion
2. See the companion's actions appear as dialogue bubbles in chat
3. See whose turn it is via the turn indicator
4. Receive and respond to input requests inline
5. See who's connected via presence dots
6. Have their input disabled/enabled based on turn state
