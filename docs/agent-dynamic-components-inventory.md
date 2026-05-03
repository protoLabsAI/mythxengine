# Agent Dynamic Components — Inventory (SoloView)

> **Phase 0 inventory** for the chat + agent flows audit. Catalogues every dynamic component the agent can render into the SoloView via the chat stream, so subsequent improvement work has a clear starting surface.
>
> **Scope:** SoloView shell + NarrativeChat (the solo-play surface at `/solo/[sessionId]`). Multiplayer-only views (PlayerView, GMView, SharedView) reuse most of the same renderers but add party-coordination layers — covered separately when those flows come up for audit.

## 1. Pipeline overview

```
┌─────────────────────────────────────────────────────────────────────────┐
│  Agent (LLM) emits structured tool calls during streamText()           │
└─────────────────────────────────────────────────────────────────────────┘
              ↓
┌─────────────────────────────────────────────────────────────────────────┐
│  /api/chat route — merges server tools + client tools into one ToolSet  │
│  Server tools execute on the server; client tools are pass-through      │
└─────────────────────────────────────────────────────────────────────────┘
              ↓ (streamed UIMessage parts)
┌─────────────────────────────────────────────────────────────────────────┐
│  SoloView                                                               │
│  ├─ HudBar          (persistent — character HP, time, location)        │
│  ├─ NarrativeChat                                                       │
│  │  └─ GameChatMessages — renders inline tool parts:                    │
│  │     ├─ Display cards (12 tools, fire-and-forget)                     │
│  │     ├─ Server-display cards (2 tools, render from output)            │
│  │     └─ Interactive tool parts (6 tools, blocking on user input)      │
│  └─ GameLogDrawer (collapsible side rail)                               │
│     ├─ PartyPanel                                                       │
│     ├─ GameEventFeed                                                    │
│     └─ ToolActivityLog                                                  │
└─────────────────────────────────────────────────────────────────────────┘
```

**Tool registration entry point:** `apps/web/src/app/api/chat/route.ts:228`
**Client tool definitions:** `apps/web/src/lib/client-tools.ts`
**Render dispatch:** `apps/web/src/components/chat/GameChatMessages.tsx`

## 2. Display tools (fire-and-forget)

Agent emits the call with full input args; `execute()` returns immediately so the agent keeps streaming. Client renders a rich card from the input args. All currently registered:

| Tool                  | Renderer              | Source                                           | Trigger pattern                                           |
| --------------------- | --------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| `showDiceRoll`        | `DiceRollCard`        | `components/game-events/DiceRollCard.tsx`        | After `roll_dice` server tool                             |
| `showTestOutcome`     | `TestOutcomeCard`     | `components/game-events/TestOutcomeCard.tsx`     | After `roll_test` (also auto-rendered from server output) |
| `showAttackResult`    | `AttackResultCard`    | `components/game-events/AttackResultCard.tsx`    | After `attack` (also auto-rendered)                       |
| `showCharacterUpdate` | `CharacterUpdateCard` | `components/game-events/CharacterUpdateCard.tsx` | After `update_character`                                  |
| `showStressChange`    | `StressChangeCard`    | `components/game-events/StressChangeCard.tsx`    | After `push_roll` / `resist_consequence`                  |
| `showClockTick`       | `ClockTickCard`       | `components/game-events/ClockTickCard.tsx`       | After `tick_clock`                                        |
| `showRestResult`      | `RestResultCard`      | `components/game-events/RestResultCard.tsx`      | After `take_rest`                                         |
| `showInventoryChange` | `InventoryChangeCard` | `components/game-events/InventoryChangeCard.tsx` | After `buy_item` / `sell_item`                            |
| `showSceneImage`      | `ImageCard`           | `components/game-events/ImageCard.tsx`           | After `generate_scene_image`                              |
| `showPortrait`        | `ImageCard`           | (same)                                           | After `generate_portrait`                                 |
| `showItemArt`         | `ImageCard`           | (same)                                           | After `generate_item_art`                                 |
| `revealPrivateInfo`   | `PrivateRevealCard`   | `components/game-events/PrivateRevealCard.tsx`   | When agent learns private info to reveal                  |

**Registry constant:** `DISPLAY_TOOLS` set at `GameChatMessages.tsx:383`. Card components all live under `components/game-events/`.

## 3. Server-display tools (auto-render from output)

Server tools whose response payload the chat auto-renders via `renderServerDisplayTool` — no separate `show*` call needed. Saves a round-trip but limits the agent's ability to suppress display.

| Tool        | Renderer           | Notes                                                                                         |
| ----------- | ------------------ | --------------------------------------------------------------------------------------------- |
| `roll_test` | `TestOutcomeCard`  | Maps `output.skill / outcome / margin / position / effectLevel / suggestedMoves` → card props |
| `attack`    | `AttackResultCard` | Maps `output.hit / damage / outcome / defenderHp / defeated` → card props                     |

**Registry constant:** `SERVER_DISPLAY_TOOLS` set at `GameChatMessages.tsx:400`. Dispatch in `renderServerDisplayTool` (line 404).

## 4. Interactive tools (blocking — pause stream until client returns result)

Have **no** `execute()` function, so the AI SDK stream halts until the client calls `addToolResult()`. Used for inputs that need a player decision before the agent can continue.

| Tool                  | Renderer                                             | Source                                                                                       | What it does                                                                       |
| --------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `showDialogue`        | `DialogueStage` (full) / `DialogueToolPart`          | `components/stage/DialogueStage.tsx`                                                         | NPC speech bubble + 2-4 response choices. Player picks → result returned           |
| `showShop`            | `ShopStage` (full) / `ShopToolPart`                  | `components/stage/ShopStage.tsx`                                                             | Shop UI with item list, gold balance, buy/sell. Player completes → result returned |
| `requestCombatAction` | `CombatActionForm`                                   | `components/interrupts/forms/CombatActionForm.tsx`                                           | Combat action picker (attack/move/dodge/etc.)                                      |
| `requestConfirmation` | `ConfirmationForm`                                   | `components/interrupts/forms/ConfirmationForm.tsx`                                           | Yes/no confirmation prompt                                                         |
| `requestSelection`    | `SelectionForm`                                      | `components/interrupts/forms/SelectionForm.tsx`                                              | Pick-one-from-N picker                                                             |
| `requestPartyActions` | `PlayerActionForm` (per-PC) wrapped in `ActionRound` | `components/interrupts/forms/PlayerActionForm.tsx`, `components/multiplayer/ActionRound.tsx` | Per-player simultaneous prompts (split party / multiplayer pattern)                |

**Registry constant:** `INTERACTIVE_TOOLS` set at `GameChatMessages.tsx:449`. Dispatch in the renderer at line 977.

**Targeting semantics:** Each interactive tool accepts `targetPlayerId?` so the agent can address a specific PC. Untargeted PCs see a "waiting on Captain Ravens..." indicator instead of the form. Logic at `GameChatMessages.tsx:966`.

## 5. Persistent SoloView chrome (not chat-rendered)

These are NOT dynamic components in the agent's tool surface — they're driven by `GameStateContext` snapshots and re-render on state change. Listed for completeness because they're often confused with chat-rendered components.

| Component         | Source                                       | Driven by                                                             |
| ----------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `HudBar`          | `components/game/HudBar.tsx`                 | `state.characters[me]`, `state.time`, `currentLocationId`             |
| `PartyPanel`      | `components/game/PartyPanel.tsx`             | `state.characters` (excluding self)                                   |
| `GameEventFeed`   | `components/game-events/GameEventFeed.tsx`   | EventBus stream (server-pushed)                                       |
| `ToolActivityLog` | `components/game-events/ToolActivityLog.tsx` | `messages` (post-hoc summary of all tool parts)                       |
| `GameLogDrawer`   | `components/game-log/`                       | Collapsible chrome — wraps Party + Events + ToolActivity              |
| `ActSummaryCard`  | `components/chat/ActSummaryCard.tsx`         | `useActHistory` hook — surfaces "Act 1 / 2 / 3" recaps inline in chat |

## 6. Observations + improvement opportunities

### 6.1 Coverage gaps the agent could fill but doesn't

The agent currently has no tool for:

- **Quest/objective updates** — there's a `update_quest_status` server tool but no `showQuestUpdate` card. Quest changes pass through silently
- **Lead/clue reveal** — `reveal_lead` server tool exists but no card; reveals only appear as post-hoc events in the GameLogDrawer
- **Time advance** — `advance_time` happens silently (HudBar updates but no in-chat marker for "3 hours pass")
- **Faction reputation shifts** — no card for relationship changes (`update_relationship` is silent)
- **Scene transitions / location change** — `set_party_location` is silent; the agent has to write narrative prose rather than display a "→ Harbor District" transition card
- **Initiative roll / combat start** — `start_combat` is silent; first combat action surprises the player

### 6.2 Display tools that should arguably be server-display

`showStressChange`, `showClockTick`, `showCharacterUpdate`, `showInventoryChange`, `showRestResult` all fire after a known server tool. Auto-rendering them from the server tool output (like `roll_test` / `attack` already do) would:

- Save tokens (agent doesn't have to emit the `show*` call)
- Eliminate the "agent forgot to call show\* after the server tool" failure mode (currently silent)
- Remove ~5 entries from `client-tools.ts`

### 6.3 Interactive tools — overlapping responsibilities

`requestSelection` (single-PC) and `requestPartyActions` (per-PC) cover overlapping ground. The agent has to pick which one to call; in practice it tends toward `requestPartyActions` even for single-PC moments because the prompt scaffolding is more permissive. Worth considering whether `requestSelection` survives or gets folded in.

### 6.4 Discoverability + agent prompt hygiene

The system prompt nudges the agent toward calling the right `show*` tool but the rules are spread across `apps/web/src/app/api/chat/route.ts` (lines 470-540) and the markdown prompts in `packages/prompts/`. A consolidated "tool catalog" in the system prompt — formatted as the table in §2 — would let the agent reference the canonical mapping rather than infer it.

### 6.5 Storybook coverage

Of the 18 tool renderers above:

- `DiceRollCard`, `TestOutcomeCard`, `AttackResultCard`, `CharacterUpdateCard`, `StressChangeCard`, `ClockTickCard`, `RestResultCard`, `InventoryChangeCard`, `ImageCard`, `PrivateRevealCard` — **all storied** under `4-Game/Display/`
- `DialogueStage`, `ShopStage`, `CombatActionForm`, `ConfirmationForm`, `SelectionForm`, `PlayerActionForm`, `ActionRound`, `ActSummaryCard` — **all storied** under `4-Game/` or `5-Forms/`

Coverage is good. What's missing is a top-level **"Agent Tool Catalog"** view in Storybook that maps tool name → card, so authors of new agent prompts can see the available palette in one place. Could live as `1-Docs/AgentToolCatalog.mdx` or as a feature story under `9-Features/Chat/`.

## 7. Suggested next-step PRs

Based on the gaps in §6, ordered by leverage:

| #   | Scope                                                                                    | Impact                                                              |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | **AgentToolCatalog mdx** in Storybook — table of all 20 tools with live cards            | Discoverability — agent prompt authors get a single reference       |
| 2   | **Promote display tools to server-display** for the 5 candidates in §6.2                 | Token savings + eliminates "agent forgot to call show\*"            |
| 3   | **Add missing display cards** — quest update, lead reveal, time advance, location change | Closes silent-state-change gaps that hurt the gameplay loop         |
| 4   | **Consolidate `requestSelection` into `requestPartyActions`** if user agrees             | Smaller agent surface, one less decision for the agent to get wrong |
| 5   | **System-prompt tool catalog table**                                                     | Reduces "agent calls wrong show tool" rate                          |

Each is a small, focused PR (1-3 hours).
