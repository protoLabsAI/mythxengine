# Play Loop Architecture

How a solo session runs end-to-end: UI → `/api/chat` → tools → rendered cards.

This is the **chat-first SoloView** path, which is canonical today. Page-based scenes (`GameLoopView`) are parked, not abandoned — see the banner comments on `apps/web/src/components/views/GameLoopView.tsx` and `apps/web/src/server/game-loop/index.ts`.

## High-level flow

```text
                  ┌─────────────────────────────────────────────────┐
                  │                                                 │
   ┌──────────┐   │   ┌──────────────┐    ┌─────────────────────┐   │
   │   User   │───┼──▶│  SoloView    │───▶│  /api/chat (POST)   │   │
   │ (browser)│   │   │ (NarrativeChat│    │  Next.js route      │   │
   └──────────┘   │   │  + cards)     │    └──────────┬──────────┘   │
        ▲         │   └──────────────┘               │              │
        │         │          ▲                       │              │
        │         │          │ stream                │ streamText() │
        │         │          │ (UI parts)            ▼              │
        │         │          │              ┌─────────────────────┐ │
        │         │          └──────────────│  Anthropic via      │ │
        │         │                         │  @ai-sdk/anthropic  │ │
        │         │                         └──────────┬──────────┘ │
        │         │                                    │            │
        │         │                                    │ tool call  │
        │         │                         ┌──────────▼──────────┐ │
        │         │                         │  Shared tools       │ │
        │         │                         │  (@mythxengine/tools)   │ │
        │         │                         └──────────┬──────────┘ │
        │         │                                    │ writes     │
        │         │                         ┌──────────▼──────────┐ │
        │         │                         │  SQLite (data/      │ │
        │         │                         │  mythx.db)          │ │
        │         │                         └─────────────────────┘ │
        │         │                                                 │
        │         │   EventBus (publish/subscribe)                  │
        │         │   ┌─────────────────────────────────────┐       │
        │         └──▶│  /ws/game/:sessionId WebSocket      │       │
        │            │  - state events                      │       │
        │            │  - chat-stream deltas                │       │
        │            │  - tool-call notifications           │       │
        │            └──────────────────────────────────────┘       │
        └─────────────────────────────────────────────────────────────┘
```

The chat route does NOT use LangGraph. The standalone `apps/agent` server does (via `@mythxengine/agents` `createRPGDeepAgent`), but it's not in the live web path. Both consume the same shared tools and same system-prompt assembly.

## Files of record

| Concern                   | File                                                               |
| ------------------------- | ------------------------------------------------------------------ |
| UI entry / session boot   | `apps/web/src/app/(frontend)/solo/[sessionId]/Client.tsx`          |
| Host vs joiner branching  | `apps/web/src/components/views/SoloSessionContent.tsx`             |
| Chat shell                | `apps/web/src/components/views/SoloView.tsx`                       |
| Chat hook                 | `apps/web/src/hooks/use-game-chat.ts`                              |
| Chat route                | `apps/web/src/app/api/chat/route.ts`                               |
| System prompt assembly    | `packages/agents/src/system-prompt.ts`                             |
| Tool surface (server)     | `apps/web/src/lib/active-tools.ts`                                 |
| Tool surface (client)     | `apps/web/src/lib/client-tools.ts`                                 |
| Tool result rendering     | `apps/web/src/components/chat/GameChatMessages.tsx`                |
| Persistence               | `packages/storage/src/managers/{act,session,worldpack}-manager.ts` |
| Custom server (WS bridge) | `apps/web/server.ts`                                               |

## Request lifecycle (one chat turn)

1. **User types** in `NarrativeChat` (rendered by `SoloView`). The `useGameChat` hook (`apps/web/src/hooks/use-game-chat.ts`) wraps the AI SDK v6 `useChat` with a `DefaultChatTransport` posting to `/api/chat`.

2. **Hook serializes** the full active-act `UIMessage[]` (filtering only `[SYSTEM:*]` user messages) and posts.

3. **`/api/chat` route**:
   - Auth check (cookie-based JWT via `useSessionIdentity`)
   - Detects `GamePhase` from session state (`session-selection` | `world-creation` | `gameplay`) via `detectGamePhase` from `@mythxengine/agents/system-prompt`.
   - Selects tool subset via `selectToolPhase` (PR #254): combat tools when `session.combat.active`, otherwise exploration.
   - Builds the **system prompt as two halves** (`buildSystemPromptParts`):
     - `staticPart` — base + phase + templates + party roster. Pinned for Anthropic prompt caching via `cacheControl: { type: "ephemeral" }`.
     - `dynamicPart` — pre-loaded session snapshot + world summary + Previously block + PC internal states + pacing state + scene transition nudge.
   - Memoizes the world summary by `worldPackId` (immutable mid-session).
   - Calls `streamText({ model, system: [staticMsg(cached), dynamicMsg], messages, tools, ... })`.

4. **Anthropic streams** text + tool calls. Each chunk is broadcast to the EventBus channel `session:<id>:chat` so multiplayer joiners see real-time deltas.

5. **Tool calls** route to one of:
   - **Server-side tools** (from `@mythxengine/tools` via `toAISDKTools`) — execute synchronously, return JSON, written back to the model as a tool result.
   - **Client-side display tools** (from `getClientTools()`) — `execute()` returns args verbatim; the UI renders a card from those args. Fire-and-forget.
   - **Client-side interactive tools** — no `execute`, the stream pauses until `addToolOutput()` resolves with the player's choice. Includes `requestPartyActions`, `showDialogue`, `showShop`, etc.

6. **Cards render** in `GameChatMessages.tsx`. The component walks each message's `parts[]` and dispatches by tool name. Display tools render rich cards (DiceRollCard, TestOutcomeCard, ImageCard, etc.); interactive tools render forms or stages that block on `addToolOutput`.

## System prompt structure

Composed by `packages/agents/src/system-prompt.ts`. Single source of truth for both the chat route (via `streamText`) and the deep-agent server (via `createAgent`). See the file for canonical ordering.

### Static slab (cached)

| Section                | Source                                                                |
| ---------------------- | --------------------------------------------------------------------- |
| Base                   | `deep-agent/system.md` (template) + `SESSION_ID` / `WORLD_PACK_ID`    |
| Phase prompt           | `deep-agent/phase-{gameplay,session-selection,...}.md`                |
| Action rendering       | `deep-agent/action-rendering.md` (gameplay only)                      |
| Player interaction     | `deep-agent/player-interaction.md` (gameplay only)                    |
| Engine flows           | `deep-agent/engine-flows.md` (gameplay only)                          |
| Companion intelligence | `deep-agent/companion-intelligence.md` (gameplay only)                |
| Auto-mode              | `deep-agent/auto-mode.md` (when `playMode === "auto"`)                |
| Tone guidance          | `deep-agent/tone-guidance.md` (when tone provided; Mustache-filtered) |
| Image generation       | `deep-agent/image-generation.md` (gameplay only)                      |
| Party roster           | inline (built from `humanPlayers + aiCompanions`)                     |

### Dynamic tail (uncached, per-turn)

| Section                | Source                                                             |
| ---------------------- | ------------------------------------------------------------------ |
| Pre-loaded context     | inline `formatSessionSnapshot(session)` + memoized world summary   |
| Previously             | inline (rendered from `priorActs`, populated by `getActSummaries`) |
| PC internal states     | inline (built from `companionStates`)                              |
| Narrative pacing       | inline (built from `pacingState`)                                  |
| Scene transition nudge | inline (when `actMessageCount > 40`)                               |
| Opening shot override  | inline at route level (turn 1 only)                                |

### Templates intentionally NOT loaded

- `scene-pacing.md` — its only behavioral hooks (`analyze_scene`, `suggest_scene_cut`) are excluded from the active toolset by design.
- `assist-mode.md` — its tools (`startGeneratingSuggestions`, `showSuggestions`) aren't implemented on this transport.

## Tool surface

Phase-scoped via `apps/web/src/lib/active-tools.ts`. Each gameplay phase is a tight **hot set** of about 30 tools (exploration 32, combat 29, dialogue 29), not the full 160+ registry — #907 lever 2 cut the old 50-tool exploration set (~12.3K tokens of JSON schema, ~57% of the cached prefix) down to the tools the GM actually reaches for mid-turn.

- **CORE** (always, ~15): `suggest_actions`; dice (`roll_dice`, `roll_test`); `add_note`; character mutators (`get_character`, `heal_character`, `damage_character`, `apply_condition`, `remove_condition`); lookup (`quick_research`, `batch_lookup`, `lookup_rule`); director state-tracking (`update_companion_state`, `update_pacing_state`); `load_skill`
- **exploration** (default, 32): scene-band openers (`start_combat`, `start_dialogue`, `browse_shop`, `take_rest`), economy (`buy_item`, `sell_item`, `modify_gold`), `use_item`, clocks (`tick_clock`, `reveal_clock`), `advance_time`, `set_party_location`, FitD stress meta (`push_roll`, `resist_consequence`, `flashback`, `adjust_stress`, `recover_stress`)
- **combat** (29): combat core (`start_combat`, `roll_initiative`, `attack`, `apply_damage`, `add_combat_condition`, `next_turn`, `end_combat`, `get_combat_state`), `tick_clock`, `advance_time`, FitD stress meta (`push_roll`, `resist_consequence`, `flashback`, `adjust_stress`)
- **dialogue** (29): `start_dialogue` + the transitions out of it (`start_combat`, `browse_shop`, `buy_item`, `sell_item`, `modify_gold`), `use_item`, `set_party_location`, `advance_time`, `reveal_clock`, FitD stress meta (as combat)
- **world-gen**: generation + world pack management

**Per-step recompute.** The frame executor keys the active set on the CURRENT phase and recomputes it from session state on **every** provider step (`resolveActiveToolNames`): `session.combat?.active` → `combat`, otherwise → `exploration`. While the phase is unchanged the list is byte-identical step to step (same names, same order), so the Anthropic tool-prefix cache holds for the whole run of same-phase steps. A mid-turn `start_combat` (→ combat) or `end_combat` (→ exploration) flips the phase and costs exactly one tools-prefix cache miss — accepted, because transitions are rare. The executor still REGISTERS the bounded exploration∪combat union with the transport so a transition's new-phase tools validate and dispatch the instant the flag flips; only what is advertised to the model each step narrows to the current phase.

Dropped capabilities (the long tail: per-entity `get_*` reads, `generate_*`, `upgrade_inventory`, `add_npc`, the AI-player turn pair, …) stay reachable without riding in the cached tool block: world reads go through `quick_research` / `batch_lookup`, and guidance/playbooks through `load_skill` (all in CORE). The agent does NOT see individual `get_*` lookup tools during gameplay — those return full JSON blobs that bloat context; `quick_research` / `batch_lookup` return compact markdown summaries (~5ms per call). Scene art is not a GM tool at all — the frame loop generates it automatically (`apps/web/src/server/frames/scene-art.ts`).

## Persistence

- **SQLite** (`data/mythx.db`) is the source of truth. Tables: `sessions`, `world_packs`, `messages`, `acts`, `push_subscriptions`. Wrapped by `SqliteSessionManager`, `SqliteWorldPackManager`, `ActManager`.
- **localStorage** (`mythx-chat-<sessionId>`) is a write-through cache for chat messages, used as a fast restore on mount.
- **Server side** writes the active act's `messages` JSON blob to the `acts` row on every `status === "ready"` transition (debounced 500 ms). The `useGameChat` hook serializes the array and POSTs to `/api/sessions/:id/acts/active`.
- **EventBus** (`apps/web/src/server/eventBus/`) is in-memory; Redis is stubbed but not implemented. Multi-instance deploy will not currently work.

## Acts & narrative memory

The chat history visible to the model is just the **active act** — not the entire session. Acts auto-break on:

- `frame_scene` (any) — hard break
- `start_combat` / `end_combat` if `messages.length >= 25` — hard break
- `advance_time >= 30` minutes if `messages.length >= 25` — soft break
- `messages.length >= 37` — pure-count break

When an act closes, `apps/web/src/lib/act-summary.ts` generates a title + 2-3 sentence prose summary + key events asynchronously. **These summaries are read back into the system prompt** as the "Previously" block (PR #256) so the model has narrative memory across boundaries.

## Render channels (UI)

Every model output reaches the player via one of three channels:

1. **Chat text** — narrative prose between tool calls. Rendered by `GameChatMessages.tsx` as plain text in the message stream.
2. **Display actions** — fire-and-forget cards (`DiceRollCard`, `TestOutcomeCard`, `AttackResultCard`, `CharacterUpdateCard`, `StressChangeCard`, `ClockTickCard`, `RestResultCard`, `InventoryChangeCard`, `ImageCard`, `PrivateRevealCard`). The `execute()` returns args verbatim; the UI renders the card.
3. **Interactive actions** — block the agent stream until the player resolves. `requestPartyActions` is the default (per-PC prompt cards). `showDialogue`, `showShop`, `requestCombatAction`, `requestConfirmation`, `requestSelection` are alternatives for narrower flows.

`requestPartyActions` is unusual — its resume path goes through an HTTP+EventBus side channel (`/api/sessions/:id/action-round`) rather than direct tool-result. See `GameChatMessages.tsx` `PartyActionsToolPart` and `apps/web/src/components/multiplayer/ActionRound.tsx`.

## What's parked

`apps/web/src/components/views/GameLoopView.tsx` and the supporting subtree (`apps/web/src/hooks/use-game-loop.ts`, `apps/web/src/server/game-loop/`) implement page-based scenes driven by EventBus state instead of streamed tool parts. They're real, tested, and not wired into any production flow today. **Long-term vision** is page-based; for now the chat-first SoloView is the priority. Each entry-point file has a banner comment.

Multiplayer is deferred. Its role views are gone: `GMView` was deleted in PR #254, and `PlayerView` and `SharedView` were removed after the chat surface retired (#874).
