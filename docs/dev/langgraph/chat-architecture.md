# Chat Architecture

This document describes the **current** request flow for in-game chat — from user input through tool execution and back to rendered messages.

> **Why this doc exists.** Earlier iterations of the chat path went through CopilotKit and a LangGraph `rpgAgent` graph. That stack was removed when we moved to Vercel AI SDK's `streamText` for tighter control over tool execution + streaming. The four archived docs under [`_archive/`](./_archive/) document the prior architecture for historical context only.

## Stack at a glance

| Concern                | Technology                                                                                      |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| Frontend orchestration | Vercel AI SDK v6 (`@ai-sdk/react`'s `useChat`)                                                  |
| Transport              | `DefaultChatTransport` over `POST /api/chat`                                                    |
| Server runtime         | Next.js Node runtime                                                                            |
| Agent                  | AI SDK `streamText` (no LangGraph in this path)                                                 |
| Tool registry          | `@mythxengine/tools` (~120 server tools) + `apps/web/src/lib/client-tools.ts` (12 client tools) |
| Persistence            | Server-first (`/api/sessions/:id/acts/active`), localStorage fallback                           |
| System prompts         | `@mythxengine/agents/system-prompt` (phase + tone composition)                                  |
| Telemetry              | `@mythxengine/agents` (`startChatTurnSpan` / `endChatTurnSpan`)                                 |
| Live state push        | EventBus → WebSocket (`apps/web/src/server/eventBus/`)                                          |

The LangGraph server (`apps/agent/`) **does not** participate in chat. It hosts the `worldGenAgent` graph for world generation only — see [`creating-orchestration-agents.md`](./creating-orchestration-agents.md) for that pattern.

## Request flow

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ FRONTEND (apps/web)                                                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  Route: /world/{worldId}/session/{sessionId}                                │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │ useGameChat(sessionId, worldId)                                     │   │
│  │   ├── useChat({ transport, messages, onFinish })                    │   │
│  │   │     └── DefaultChatTransport                                    │   │
│  │   │           ├── api: "/api/chat"                                  │   │
│  │   │           ├── prepareSendMessagesRequest:                       │   │
│  │   │           │     - drops [SYSTEM:*] messages                     │   │
│  │   │           │     - appends sessionId / worldPackId / phase / tone│   │
│  │   │           │       to the request body                           │   │
│  │   │           └── sendAutomaticallyWhen:                            │   │
│  │   │                 lastAssistantMessageIsCompleteWithToolCalls     │   │
│  │   │     (auto-continues after each tool round-trip)                 │   │
│  │   ├── act-breaking heuristics (frame_scene, combat boundaries,     │   │
│  │   │   message-count thresholds → POST new act)                      │   │
│  │   └── persistence (server-first save, localStorage fallback)        │   │
│  │                                                                     │   │
│  │   ┌─────────────────────────────────────────────────────────────┐  │   │
│  │   │ GameChatMessages — renders messages[] from useGameChat      │  │   │
│  │   │   - dispatches tool parts via category sets                 │  │   │
│  │   │     (DISPLAY_TOOLS / SERVER_DISPLAY_TOOLS / INTERACTIVE)    │  │   │
│  │   │   - submits player responses via addToolOutput()            │  │   │
│  │   │     (interactive tools resume the AI SDK loop)              │  │   │
│  │   └─────────────────────────────────────────────────────────────┘  │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      │ POST /api/chat
                                      │ { messages, sessionId, worldPackId,
                                      │   phase, tone }
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ /api/chat/route.ts (Next.js, runtime: nodejs)                               │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  1. Validate request body (Zod)                                             │
│  2. Build ToolContext via createSqliteToolContext()                         │
│       - sessions, worldPacks, eventBus, sessionId, worldPackId              │
│  3. Detect game phase from session state (detectGamePhase)                  │
│  4. Convert allSharedTools → AI SDK format via toAISDKTools()               │
│  5. Select active subset via getActiveTools(phase, combatActive)            │
│  6. Merge in CLIENT_TOOLS via getClientTools()                              │
│       (client-side tools have no `execute` — stream pauses for them)        │
│  7. Compose system prompt via buildSystemPromptParts(phase, tone)           │
│       - base system prompt (deep-agent/system.md)                           │
│       - phase-specific prompt (deep-agent/phase-{phase}.md)                 │
│       - tone guidance (deep-agent/tone-guidance.md)                         │
│  8. Wrap in startChatTurnSpan / endChatTurnSpan (OTel + Langfuse)           │
│  9. streamText({ model, system, messages, tools, ... })                     │
│ 10. Stream UI deltas back via the AI SDK's data stream protocol             │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│ Tool execution + streaming                                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  Server tools (have `execute`): the LLM picks a tool, AI SDK runs it        │
│    server-side, the result streams back as a `tool-result` part.            │
│    Examples: roll_test, attack, advance_time, generate_scene_image, etc.    │
│                                                                             │
│  Client tools (no `execute`): the LLM emits a `tool-call`, the stream       │
│    pauses on that part. The frontend renders the matching component         │
│    (interactive UI), the user responds, the frontend calls                  │
│    `addToolOutput({ toolCallId, output })`, AI SDK's auto-continue          │
│    triggers another POST that resumes the conversation with the result.     │
│    Examples: showDialogue, showShop, requestPartyActions.                   │
│                                                                             │
│  EventBus side-channel: state-changing tools also emit events on            │
│    session:{id}:* channels. The web app's WebSocket subscribes per          │
│    session so OTHER tabs / participants see live updates without            │
│    waiting for the chat round-trip to land.                                 │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Tool registry

Two registries merge at request time:

### 1. Server tools — `@mythxengine/tools` (~120 across 20+ domains)

Defined transport-agnostically using `defineSharedTool({ name, description, inputSchema, handler })`. The MCP server adapts them via `toMCPTools()`; the chat route adapts them via `toAISDKTools()`. Same definition, two transports.

Domains include: dice, sessions, world-pack, characters, players, time, combat, turns, clocks, leads, relationships, stress, inventory, shop, rest, dialogue, scene-framing, location, gm-guidance, encounters, investigation, portable-clues, engagement, image-gen, lookup.

The chat route narrows the active set per phase (e.g. `combat`-phase exposes attack/initiative tools, `exploration`-phase de-emphasizes them) via `getActiveTools(phase, combatActive)`.

### 2. Client tools — `apps/web/src/lib/client-tools.ts` (12 total)

Tools whose "execution" is rendering a React component and waiting for user interaction. No `execute` field — the LLM call pauses on the tool-call part, the frontend handles it, and the user's response gets pumped back via `addToolOutput`.

| Tool                  | Category                  |
| --------------------- | ------------------------- |
| `showDiceRoll`        | display (fire-and-forget) |
| `showTestOutcome`     | display                   |
| `showAttackResult`    | display                   |
| `showSceneImage`      | display                   |
| `showPortrait`        | display                   |
| `showItemArt`         | display                   |
| `revealPrivateInfo`   | display                   |
| `showDialogue`        | interactive               |
| `showShop`            | interactive               |
| `requestCombatAction` | interactive               |
| `requestConfirmation` | interactive               |
| `requestPartyActions` | interactive               |

### 3. Server-display tools (auto-rendered)

A subset of server tools (`SERVER_DISPLAY_TOOLS` in `GameChatMessages.tsx`) are auto-rendered as cards directly from their tool-result output — no `show*` companion call required. This is the `roll_test → TestOutcomeCard`, `attack → AttackResultCard`, `tick_clock → ClockTickCard` pattern. See the AgentToolCatalog Storybook story for the full mapping.

## Dispatch in `GameChatMessages.tsx`

Three sets drive routing:

```typescript
const DISPLAY_TOOLS = new Set([
  "showDiceRoll",
  "showTestOutcome",
  "showAttackResult",
  "showSceneImage",
  "showPortrait",
  "showItemArt",
  "revealPrivateInfo",
]);

const SERVER_DISPLAY_TOOLS = new Set([
  "roll_test",
  "attack",
  "tick_clock",
  "update_character",
  "buy_item",
  "sell_item",
  "take_rest",
  "push_roll",
  "resist_consequence",
  "reveal_lead",
  "advance_time",
  "set_party_location",
  "update_relationship",
]);

const INTERACTIVE_TOOLS = new Set([
  "showDialogue",
  "showShop",
  "requestCombatAction",
  "requestConfirmation",
  "requestPartyActions",
]);
```

Each tool part on each assistant message gets routed:

- In `DISPLAY_TOOLS` → `renderDisplayTool()` reads input args and renders a card
- In `SERVER_DISPLAY_TOOLS` → `renderServerDisplayTool()` reads tool-result output and renders a card
- In `INTERACTIVE_TOOLS` → renders a stage component (dialogue, shop, etc.) that calls `addToolOutput` on user response
- Otherwise → quiet acknowledgment chip (debug-visible, not part of the narrative)

Look at the [`AgentToolCatalog` Storybook story](../../../stories/9-Features/Chat/AgentToolCatalog.stories.tsx) to see every tool's rendered output side-by-side.

## System prompt assembly

`buildSystemPromptParts(phase, tone)` from `@mythxengine/agents/system-prompt` composes the system prompt from three layers:

```text
┌─────────────────────────────────────────────────────────────┐
│  Base prompt (deep-agent/system.md)                         │
│    Core GM guidance — invariant across phases               │
├─────────────────────────────────────────────────────────────┤
│  + Phase-specific prompt (when applicable)                  │
│    - phase-session-selection.md (no session active)         │
│    - phase-gameplay.md (active gameplay)                    │
├─────────────────────────────────────────────────────────────┤
│  + Tone guidance (when tone is set on the session)          │
│    - tone-guidance.md with vocabulary for                   │
│      dark / heroic / comedy / mystery / horror              │
└─────────────────────────────────────────────────────────────┘
```

Phase is detected from session state: `session-selection` (no session), `world-creation` (no worldPackId), `gameplay` (everything wired). The session state's `tone` field is set during character creation.

## Persistence

Two layers, server-first:

1. **Server**: each act gets a row in SQLite via `/api/sessions/:id/acts/active`. The frontend POSTs the current message list after every assistant turn.
2. **localStorage fallback**: if the server is unreachable (offline mode, dev server stopped) the messages still serialize to `mythx-chat-{sessionId}` so a refresh recovers in-progress work.

`useGameChat` also runs **act-breaking heuristics** (`frame_scene` calls, combat boundaries, message-count thresholds) to start a new act before the current one grows unwieldy. New acts get their own DB row + chat-history slice.

## Telemetry

Each request is wrapped in an OTel span via `startChatTurnSpan` / `endChatTurnSpan`. The Langfuse OTel processor picks these up + the model's own `gen_ai.*` attributes get attached. See `packages/agents/src/telemetry.ts` and the OTel filter notes in agent memory.

## Files involved

| File                                                | Purpose                                                        |
| --------------------------------------------------- | -------------------------------------------------------------- |
| `apps/web/src/hooks/use-game-chat.ts`               | The hook — transport, persistence, act-breaking                |
| `apps/web/src/components/chat/GameChatMessages.tsx` | Renders messages + dispatches tool parts                       |
| `apps/web/src/lib/client-tools.ts`                  | Client tool definitions (12 tools, no `execute`)               |
| `apps/web/src/lib/active-tools.ts`                  | `getActiveTools(phase, combatActive)` — phase-aware narrowing  |
| `apps/web/src/app/api/chat/route.ts`                | The streamText entry point + tool composition                  |
| `apps/web/src/lib/sqlite-tool-context.ts`           | `createSqliteToolContext()` — per-request context for handlers |
| `packages/agents/src/system-prompt.ts`              | `buildSystemPromptParts` + `detectGamePhase`                   |
| `packages/agents/src/telemetry.ts`                  | `startChatTurnSpan` / `endChatTurnSpan`                        |
| `packages/tools/src/`                               | The shared tool registry (~120 tools)                          |
| `packages/tools/src/index.ts`                       | `allSharedTools` + `toAISDKTools` adapter                      |
| `packages/prompts/src/raw/deep-agent/`              | `system.md`, `phase-*.md`, `tone-guidance.md`                  |
| `apps/web/src/server/eventBus/`                     | EventBus + WebSocket relay for live state push                 |

## What's NOT here

- **CopilotKit** — removed. The chat surface uses AI SDK directly.
- **`/api/copilotkit/route.ts`** — removed. Existed historically as the bridge from CopilotKit's runtime to the LangGraph server (see the archived [`rpgagent-architecture.md`](./_archive/rpgagent-architecture.md) for what it used to do); deleted when chat moved to the AI SDK path.
- **The `rpgAgent` LangGraph graph** — removed. See the rip PR + `apps/agent/README.md`.
- **`thread_id` propagation hacks** — `sessionId` rides in the request body now. There is no LangGraph thread to align with.
- **The COORDINATOR / GM_RESEARCHER / DEEP_ROLEPLAY / AI_PLAYER subagent split** — the AI SDK approach uses a single tool registry per request with phase-based narrowing instead of named subagents.

If any of the above is something you need to bring back, that's a meaningful architectural decision — open a discussion before reaching for the archived docs.
