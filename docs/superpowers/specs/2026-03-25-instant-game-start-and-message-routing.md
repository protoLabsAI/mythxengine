# Instant Game Start + Message Routing

**Date:** 2026-03-25
**Status:** Approved
**Approach:** Server-side context injection + UI message filtering

## Problem

1. **Slow game start**: Agent calls `load_session` + `load_world_summary` on first message, generating 4-5 "thinking out loud" chat messages before the actual opening scene. The data already exists on the server.

2. **Tool noise in chat**: Tool calls, agent reasoning, and internal state management messages pollute the narrative chat. These should go to the game log.

## Feature 1: Pre-Loaded Context Injection

### How It Works

The chat route (`/api/chat`) already receives `sessionId` and `worldPackId`. On the **first message** of a new/continued session, the server loads session state and world summary, formats them, and injects them into the system prompt. The agent skips tool calls and opens directly with narrative.

### Implementation

**Server-side (`apps/web/src/app/api/chat/route.ts`):**

```typescript
// When startContext is present in body, pre-load data
if (body.startContext) {
  const session = await toolContext.sessions.get(sessionId);
  const worldSummary = worldPackId ? await toolContext.worldPacks.loadSummary(worldPackId) : null;
  // Pass to system prompt builder
}
```

**System prompt (`apps/web/src/app/api/chat/system-prompt.ts`):**

Append a `## Pre-Loaded Context` section with formatted session state and world summary. Update the First Message Protocol to say "Context is already loaded — proceed directly to the opening scene."

**Format functions:**

- `formatSessionSnapshot(session)` → characters (name, HP, archetype, controlType), time, notes count, combat state
- `formatWorldSummary(world)` → seed (name, genre, tone, premise), location names, NPC names, situation hooks

**System prompt update:**

Replace the "CRITICAL: First Message Protocol" section dynamically when pre-loaded context is available:

```markdown
## Session & World Context (Pre-Loaded)

### Session

- Characters: Kael Duskborn (The Brute, 14/14 HP, PLAYER), Mira Voss (The Brain Trust, 8/8 HP, AI), ...
- Time: Day 1, 6:00 AM
- Location: [starting location from world]
- Status: New session, no notes

### World: Springfield Inferno

- Genre: Comedy Horror
- Tone: Dark Comedy
- Premise: The Simpsons descend into the underworld...
- Locations: The Rift Zone, Moe's Inferno Tavern, ...
- Key NPCs: Madre Sulk, Dr. Filament, ...

**This context is already loaded. Do NOT call load_session or load_world_summary.**
**Your first message MUST be the opening scene — vivid, in-world, introducing the party.**
```

### Files

- `apps/web/src/app/api/chat/route.ts` — detect startContext, pre-load data
- `apps/web/src/app/api/chat/system-prompt.ts` — new `formatSessionSnapshot()`, `formatWorldSummary()`, conditional injection
- `packages/prompts/src/raw/deep-agent/system.md` — update First Message Protocol to handle pre-loaded case

## Feature 2: Message Routing to Game Log

### How It Works

Inspired by rabbit-hole.io's pattern: filter messages by type in the UI layer. Tool calls and agent "thinking" messages route to the game log drawer. Narrative text stays in the main chat.

### Message Types

| AI SDK Message Type                        | Route To            | Why                         |
| ------------------------------------------ | ------------------- | --------------------------- |
| Text content (role=assistant, text part)   | **Chat**            | Narrative prose — the game  |
| Tool call (role=assistant, tool-call part) | **Game Log**        | Internal mechanics          |
| Tool result (role=tool)                    | **Game Log**        | Dice results, state changes |
| System messages                            | **Hidden**          | Infrastructure              |
| User messages                              | **Chat**            | Player input                |
| Display tool results (showDiceRoll, etc.)  | **Chat** (as cards) | Visual game events          |

### Implementation

**NarrativeChat message filtering:**

Currently `NarrativeChat` renders all messages. Add a filter:

```typescript
// Split messages into chat vs log
const chatMessages = messages.filter((msg) => {
  if (msg.role === "user") return true;
  if (msg.role === "assistant") {
    // Keep if has text content or display tool parts
    return msg.parts.some((p) => p.type === "text" || isDisplayToolPart(p));
  }
  return false;
});

const logMessages = messages.filter((msg) => {
  if (msg.role === "tool") return true;
  if (msg.role === "assistant") {
    return msg.parts.some((p) => p.type === "tool-invocation");
  }
  return false;
});
```

**GameEventFeed enhancement:**

Feed `logMessages` into the game log drawer. Format tool calls as compact event entries:

- "🎲 Rolled d20+3 → 15"
- "📋 Loaded session state"
- "⚔ Started combat"
- "🔄 Advanced turn → Mira Voss (AI)"

### Files

- `apps/web/src/components/game/NarrativeChat.tsx` — message filtering
- `apps/web/src/components/views/SoloView.tsx` — pass filtered messages to chat vs log
- `apps/web/src/components/game-events/GameEventFeed.tsx` — accept tool call messages, format as events

## Dependencies

```
F1 (Pre-Loaded Context) — no deps, server-side only
F2 (Message Routing) — no deps, UI-side only
```

Both features are independent and can be built in parallel.

## Non-Goals

- Streaming partial tool results to game log in real-time (follow-up)
- Collapsible reasoning sections à la rabbit-hole (follow-up)
- WebSocket-based event streaming for tool calls (existing EventBus handles this)

## Success Criteria

1. New session opens with opening scene as FIRST message (zero loading messages)
2. Tool calls are invisible in the main chat
3. Game log shows tool activity as compact event entries
4. No regression in gameplay — agent still calls tools, results still apply
