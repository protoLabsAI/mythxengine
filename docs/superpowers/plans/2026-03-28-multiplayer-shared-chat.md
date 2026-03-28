# Multiplayer Shared Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make multiplayer chat work — host drives the AI conversation, joiners see the same chat in real-time and act on their turn.

**Architecture:** Host-drives pattern. Only one `useChat` instance (host). Joiners get read-only chat synced via WebSocket + action forms on their turn.

**Tech Stack:** React hooks, WebSocket EventBus, existing acts API, existing turn/player-action tools

**Spec:** `docs/superpowers/specs/2026-03-28-multiplayer-shared-chat-design.md`

---

## File Structure

### New Files

| File                                       | Responsibility                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------ |
| `apps/web/src/hooks/useMultiplayerChat.ts` | Read-only chat hook for joining players — loads from acts, syncs via WebSocket |

### Modified Files

| File                                                             | Changes                                                                       |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `apps/web/src/app/api/sessions/[sessionId]/acts/active/route.ts` | Emit CHAT_MESSAGES_UPDATED event after POST save                              |
| `apps/web/src/components/views/SoloSessionContent.tsx`           | Detect host vs joiner, use appropriate chat hook, skip auto-start for joiners |
| `apps/web/src/components/views/SoloView.tsx`                     | Support read-only mode (hide input bar for joiners)                           |
| `apps/web/src/components/game/NarrativeChat.tsx`                 | Support read-only mode (hide input form)                                      |
| `apps/web/src/components/multiplayer/JoinSession.tsx`            | Set isHost=false flag in sessionStorage on join                               |
| `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx`         | Set isHost=true flag in sessionStorage on create                              |

---

### Task 1: Set Host/Joiner Identity in sessionStorage

**Files:**

- Modify: `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx`
- Modify: `apps/web/src/components/multiplayer/JoinSession.tsx`

When a player creates a session (solo wizard), mark them as the host:

```typescript
sessionStorage.setItem(`session:${sessionId}:isHost`, "true");
```

When a player joins via the join flow, mark them as a joiner:

```typescript
sessionStorage.setItem(`session:${sessionId}:isHost`, "false");
```

The join flow already sets `session:${sessionId}:playerId` and `session:${sessionId}:characterId`. Just add the `isHost` flag alongside these.

- [ ] **Step 1: Add isHost=true in solo wizard**

In NewSoloClient.tsx, find where `sessionStorage.setItem` is called for characterId. Add `isHost` flag there.

- [ ] **Step 2: Add isHost=false in join flow**

In JoinSession.tsx, find where `sessionStorage.setItem` is called after successful join. Add `isHost` flag.

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(multiplayer): set host/joiner identity in sessionStorage"
```

---

### Task 2: Emit CHAT_MESSAGES_UPDATED Event on Act Save

**Files:**

- Modify: `apps/web/src/app/api/sessions/[sessionId]/acts/active/route.ts`

When the host saves messages (POST), emit an event so joiners know to refresh.

In the POST handler, after `manager.saveActiveMessages(sessionId, messages)` succeeds, emit an event:

```typescript
import { getEventBus } from "@/server/eventBus";

// After save succeeds:
try {
  const eventBus = getEventBus();
  eventBus.publish(`session:${sessionId}:chat`, {
    id: `chat-update-${Date.now()}`,
    type: "CHAT_MESSAGES_UPDATED",
    channel: `session:${sessionId}:chat`,
    timestamp: Date.now(),
    source: { type: "server" },
    sessionId,
    payload: { messageCount: messages.length },
  });
} catch {
  // EventBus not available — non-fatal
}
```

- [ ] **Step 1: Add event emission to POST handler**
- [ ] **Step 2: Commit**

```bash
git commit -m "feat(multiplayer): emit CHAT_MESSAGES_UPDATED on act save"
```

---

### Task 3: Create useMultiplayerChat Hook

**Files:**

- Create: `apps/web/src/hooks/useMultiplayerChat.ts`

This hook is for joining players — read-only chat synced via WebSocket.

```typescript
"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import type { UIMessage } from "ai";
import { useEventBusContext } from "@/contexts/EventBusContext";

export interface UseMultiplayerChatReturn {
  messages: UIMessage[];
  isLoading: boolean;
}

export function useMultiplayerChat(sessionId: string): UseMultiplayerChatReturn {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const mountedRef = useRef(true);

  // Load messages from acts on mount
  const fetchMessages = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
      if (res.ok) {
        const data = await res.json();
        const serverMessages = data.act?.messages;
        if (serverMessages && mountedRef.current) {
          setMessages(serverMessages);
        }
      }
    } catch {
      // non-fatal
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    fetchMessages();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchMessages]);

  // Subscribe to CHAT_MESSAGES_UPDATED events
  const { subscribe } = useEventBusContext();

  useEffect(() => {
    const unsub = subscribe(`session:${sessionId}:chat`, (event) => {
      if (event.type === "CHAT_MESSAGES_UPDATED") {
        // Re-fetch messages from server
        fetchMessages();
      }
    });
    return unsub;
  }, [sessionId, subscribe, fetchMessages]);

  return { messages, isLoading };
}
```

Note: The `subscribe` function comes from `useEventBusContext`. Check how it's exposed — it may need to use `useEventListener` pattern instead.

- [ ] **Step 1: Create the hook**
- [ ] **Step 2: Commit**

```bash
git commit -m "feat(multiplayer): add useMultiplayerChat hook for joining players"
```

---

### Task 4: Update SoloSessionContent — Host vs Joiner Logic

**Files:**

- Modify: `apps/web/src/components/views/SoloSessionContent.tsx`

This is the main integration point. Detect host vs joiner and use the appropriate chat hook.

### Step 1: Detect host/joiner

```typescript
const isHost =
  typeof window !== "undefined"
    ? sessionStorage.getItem(`session:${sessionId}:isHost`) !== "false"
    : true; // SSR fallback: assume host
```

Note: `!== "false"` means legacy sessions (no flag set) default to host. Only explicitly joined players are non-host.

### Step 2: Use different chat sources

For host: use `useRpgAgent` as today (runs `useChat`).
For joiner: use `useMultiplayerChat` (read-only, WebSocket synced).

```typescript
// Host: full AI connection
const hostChat = useRpgAgent(sessionId, resolvedWorldId);

// Joiner: read-only synced view
const joinerChat = useMultiplayerChat(sessionId);

// Select based on role
const messages = isHost ? hostChat.messages : joinerChat.messages;
const sendMessage = isHost ? hostChat.sendMessage : undefined;
const isStreaming = isHost ? hostChat.isStreaming : false;
const status = isHost ? hostChat.status : "ready";
const stop = isHost ? hostChat.stop : () => {};
const addToolOutput = isHost ? hostChat.addToolOutput : async () => {};
const setMessages = isHost ? hostChat.setMessages : undefined;
```

IMPORTANT: Both hooks will be called on every render (React rules — can't conditionally call hooks). The joiner's `useRpgAgent` will still mount but we just won't use its output. Actually — to avoid the auto-start issue, we need to prevent `useRpgAgent` from being called at all for joiners. Use a wrapper component:

```typescript
function HostSessionContent({ sessionId, worldId }: Props) {
  const chat = useRpgAgent(sessionId, worldId);
  // ... existing auto-start logic
  return <SoloView ... messages={chat.messages} sendMessage={chat.sendMessage} />;
}

function JoinerSessionContent({ sessionId }: Props) {
  const { messages, isLoading } = useMultiplayerChat(sessionId);
  if (isLoading) return <LoadingState message="Syncing with game..." />;
  return <SoloView ... messages={messages} readOnly />;
}

export function SoloSessionContent({ sessionId, worldId }: Props) {
  const isHost = ...;
  if (isHost) return <HostSessionContent sessionId={sessionId} worldId={worldId} />;
  return <JoinerSessionContent sessionId={sessionId} />;
}
```

### Step 3: Pass readOnly prop to SoloView

When joiner, pass `readOnly={true}` to `SoloView` which passes it to `NarrativeChat` to hide the input bar.

- [ ] **Step 1: Split into HostSessionContent and JoinerSessionContent**
- [ ] **Step 2: Commit**

```bash
git commit -m "feat(multiplayer): host/joiner split in SoloSessionContent"
```

---

### Task 5: Read-Only Mode for NarrativeChat

**Files:**

- Modify: `apps/web/src/components/views/SoloView.tsx`
- Modify: `apps/web/src/components/game/NarrativeChat.tsx`

### SoloView changes:

- Accept `readOnly?: boolean` prop
- Pass it through to `NarrativeChat`

### NarrativeChat changes:

- Accept `readOnly?: boolean` prop
- When `readOnly` is true, hide the input form (the `<form>` at the bottom)
- Still render all messages and interactive tool cards (for display)
- The joining player's action forms come from the EventBus (PLAYER_INPUT_REQUESTED), not from the chat stream — these should still work

- [ ] **Step 1: Add readOnly prop to SoloView and NarrativeChat**
- [ ] **Step 2: Hide input form when readOnly**
- [ ] **Step 3: Commit**

```bash
git commit -m "feat(multiplayer): read-only mode for joining players in NarrativeChat"
```

---

### Task 6: Build Verification + Manual Test

- [ ] **Step 1: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 2: Build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter web`

- [ ] **Step 3: Manual test**

1. Create solo game with AI companions
2. Play a few turns (establish chat history)
3. Open invite link in incognito/different browser
4. Join as a character
5. Verify: joiner sees the host's chat history
6. Verify: joiner does NOT see "Resume my adventure"
7. Host continues playing → verify joiner sees new messages in real-time
8. When AI prompts for joiner's turn → verify joiner gets action form
9. Joiner submits action → verify host sees it and AI responds
