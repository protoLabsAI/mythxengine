# Multiplayer: Simultaneous Actions + Real-Time Streaming

## Problems

1. **Actions are serial** — AI narrates for the whole party but only the host can act. Joiners wait passively until explicitly prompted (which rarely happens since the AI doesn't know about multiplayer).
2. **No real-time streaming** — joiners see messages only after the host's debounced save (~500ms after stream ends). They miss the live storytelling experience.

## Solution

### Phase-Based Multiplayer Game Loop

Replace the current "one player acts at a time" model with a phase-based loop:

```
NARRATIVE PHASE → ACTION PHASE → RESOLUTION PHASE → repeat
     (AI tells)    (all players)      (AI resolves)
```

1. **Narrative Phase**: AI streams a narrative block. ALL players see it in real-time via WebSocket.
2. **Action Phase**: All human players get prompted simultaneously. Each submits their action independently. A countdown timer (30-60s) ensures the game doesn't stall.
3. **Resolution Phase**: Once all actions are collected (or timeout), they're bundled into a single prompt and the AI narrates the combined resolution.

### Real-Time Token Streaming

The AI's streamed response is broadcast to all connected clients in real-time — not after saving.

```
/api/chat → streamText() → tokens
    ↓
Host sees tokens (useChat, as today)
    ↓
Server intercepts token stream → broadcasts via WebSocket
    ↓
Joiners see tokens in real-time (no useChat needed)
```

## Architecture

### Token Broadcasting

**Approach**: Use the AI SDK's `onChunk` callback in `streamText()` to emit tokens to the EventBus. All connected WebSocket clients receive them.

In `/api/chat/route.ts`:

```typescript
const result = streamText({
  model,
  system: systemPrompt,
  messages: modelMessages,
  tools,
  onChunk: ({ chunk }) => {
    if (chunk.type === "text-delta") {
      eventBus.publish(`session:${sessionId}:chat`, {
        type: "CHAT_TOKEN",
        payload: { delta: chunk.textDelta },
      });
    }
  },
  onFinish: ({ text }) => {
    eventBus.publish(`session:${sessionId}:chat`, {
      type: "CHAT_MESSAGE_COMPLETE",
      payload: { text },
    });
  },
});
```

**Joiner rendering**: The `useMultiplayerChat` hook subscribes to `CHAT_TOKEN` events and appends deltas to a streaming buffer. On `CHAT_MESSAGE_COMPLETE`, it refetches the full messages from acts.

### Simultaneous Action Collection

**New concept: Action Round**

When the AI reaches a decision point, it calls a new tool `request_party_actions` instead of `requestPlayerAction`:

```typescript
request_party_actions({
  sessionId,
  prompt: "The parking structure looms ahead. What does each of you do?",
  options: [
    { id: "negotiate", label: "Approach and negotiate" },
    { id: "ambush", label: "Flank and ambush" },
    { id: "distract", label: "Create a distraction" },
    { id: "watch", label: "Keep watching" },
  ],
  allowFreeText: true,
  timeoutSeconds: 60,
});
```

**Server-side collection**: This tool creates an "action round" in session state:

- Lists which players need to respond (all human-controlled PCs)
- Stores submitted actions as they come in
- Emits `ACTION_ROUND_STARTED` event to all clients
- Each client shows the action form for their character
- As players submit, `ACTION_SUBMITTED` events are broadcast
- When all humans have submitted (or timeout), emits `ACTION_ROUND_COMPLETE`
- Returns the collected actions to the AI as tool output

**AI prompt for resolution**: The tool output includes all actions:

```json
{
  "actions": [
    { "characterName": "Samuel Cross", "action": "Create a distraction" },
    { "characterName": "Cass Meridian", "action": "Flank around to the side entry" }
  ],
  "aiActions": [
    { "characterName": "Maya Reeves", "action": "Provides covering support (AI: cautious)" },
    { "characterName": "Hector Dias", "action": "Focuses on the signal lock (AI: tactical)" }
  ]
}
```

The AI then narrates everyone's actions together in one cohesive resolution.

### System Prompt Changes

The AI needs to know about multiplayer. Add to the gameplay system prompt:

```
## Multiplayer Mode

This session has multiple human players. When you reach a decision point:
1. Use `request_party_actions` instead of `requestPlayerAction`
2. Frame the prompt so ALL characters have agency, not just one
3. When resolving, narrate all actions together in one dramatic sequence
4. Don't single out one player — address the whole party

Human players: [list of human-controlled characters]
AI companions: [list of AI-controlled characters]
```

### UI Changes

**Action Round UI** (for all clients):

- Banner appears: "What does your party do?" with timer
- Each human player sees action options for THEIR character only
- As other players submit, their status updates: "✓ Cass submitted"
- AI companions auto-submit (with their playstyle reasoning)
- When all submitted (or timeout), banner closes and resolution streams

**Streaming for joiners**:

- Token-by-token rendering matching the host's experience
- Smooth scroll-to-bottom as text appears
- Tool cards (dice rolls, combat results) appear inline as they stream

## Implementation Phases

### Phase 1: Real-Time Streaming (do first)

1. Add `onChunk` token broadcasting in chat route
2. Update `useMultiplayerChat` to render streaming tokens
3. Add `CHAT_TOKEN` and `CHAT_MESSAGE_COMPLETE` event types

### Phase 2: Simultaneous Actions

1. Create `request_party_actions` tool (client-side, blocking)
2. Server-side action round state management
3. Action round UI component
4. System prompt multiplayer awareness
5. AI companion auto-action during action rounds

### Phase 3: Polish

1. Timeout handling with countdown timer
2. "Player is typing..." indicators
3. Action round history (who did what)
4. Spectator mode (watch without acting)

## Non-Goals (this pass)

- Voice/video chat
- Private messaging between players
- GM override / manual narrative injection
- More than 4 players
- Persistent player accounts (still sessionStorage-based)
