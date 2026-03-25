# Handoff: Chat-First UI & Game Loop Integration

**Date**: 2026-03-23
**Handoff Number**: 029

---

## Overview/Summary

Major session pivoting the web app UI from a multi-panel game loop layout back to a chat-first design. The chat IS the game surface — narrative, images, combat, dialogue, and interactive elements all render inline. The game loop backend was audited end-to-end, critical wiring gaps were fixed, and the EventBus event pipeline now delivers tool emitter events to browser clients.

PRs #180-#183 shipped to main today.

## Background/Context

### The V2 Sprint (earlier today)

- 14 features + 15 PRs shipped via auto-mode agents, building a game loop with separate UI panels (ScenePanel, CharacterBar, CombatView, NarrativeLog, GameLoopView)
- The agents interpreted "preserve chat as fallback" literally — they added new components alongside the old chat UI instead of replacing it
- Result: duplicate HudBars, duplicate event feeds, two input bars, chat still visible

### The Pivot

- User decided the multi-panel approach over-complicated the UX
- New vision: **chat as the game surface**, enriched with inline media (hero images, character portraits, combat scenes, items, eventually gifs/video)
- Multiplayer = shared chat room where everyone sees actions, dialogue, narrative
- V2 components (ScenePanel, CharacterBar, CombatView, NarrativeLog, GameLoopView) preserved in codebase for potential future use but not rendered

### Key Decisions

- Chat-first UI is the direction, not game loop panels
- `/api/chat` is the primary game transport (AI SDK streamText with tools)
- Game loop service handles auto-mode, play mode toggling, and will handle multiplayer actions
- Retro 4:3 viewport is a design decision, not a user preference — hardcoded on session views

## Current State

### Completed

- [x] Chat-first layout: full-screen NarrativeChat with HudBar + GameLogDrawer
- [x] NarrativeChat stripped of PixelWindow wrapper (HudBar handles controls)
- [x] Play mode toggle via game loop (set_play_mode tool via EventBus) instead of filtered chat messages
- [x] Conversation context preservation — append "Continue." instead of stripping trailing assistant messages
- [x] Missing WS channel subscriptions added (agent, dice, character, combat, gm, inventory, connection)
- [x] All PlayerActionMessage types routed through `routeActionToTool()` in game loop
- [x] STATE_SYNC events handled in `useGameStateSync`
- [x] Turn enforcement via `checkTurnAllowed()` in game loop pipeline
- [x] Compact SelectionForm with free-text fallback
- [x] AI-generated character name suggestions via Haiku
- [x] Fresh session detection (Start vs Resume)
- [x] Forced retro 4:3 viewport on all session views

### Not Yet Verified (Testing Needed Tomorrow)

- [ ] Auto-mode actually ticks and generates narrative (toggle works, but full loop untested end-to-end)
- [ ] EventBus events (dice rolls, damage, conditions) appearing in Game Log drawer
- [ ] STATE_SYNC updating client-side game state in real-time
- [ ] Turn enforcement blocking out-of-turn actions
- [ ] SelectionForm free-text "type your own" submitting correctly
- [ ] AI name suggestions returning world-thematic names
- [ ] Chat context maintained across multiple dialogue selections (the "looping response" bug was fixed but needs regression testing)
- [ ] Multiplayer: two browser tabs in same session seeing each other's actions

## Technical Approach

### Architecture (Audited)

```
Client (Browser)
  useChat → /api/chat → streamText (primary game transport)
  useGameLoop → EventBus WS → Game Loop Service (play mode, auto-mode)
  EventBusContext → WS subscriptions for real-time events

Server (Node.js)
  /api/chat route → creates ToolContext → tools execute → results stream back
  server.ts WS → forwards EventBus events to clients (all game channels now subscribed)
  Game Loop Service → handles PLAYER_ACTION events, tool execution, state sync, narration
  Auto-mode → 3s tick loop, AI picks tools via generateObject(), publishes actions
```

### Known Gaps (from audit, not yet fixed)

| Gap                           | Severity | Notes                                                                                                                                                                                                           |
| ----------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat path bypasses EventBus   | HIGH     | `/api/chat` tool executions don't emit EventBus events. Tools DO use `ctx.eventBus` which bridges to the web app EventBus via `createSqliteToolContext()`, so events SHOULD flow — but this needs verification. |
| Presence manager not started  | LOW      | Fully implemented but `startPresenceManager()` never called from `server.ts`                                                                                                                                    |
| EventBus adapters dead code   | LOW      | WS/DB/agent adapters implemented but never instantiated                                                                                                                                                         |
| `useAgentState` hook orphaned | LOW      | Subscribes to a channel nothing publishes to                                                                                                                                                                    |

## Key Files

| File                                                              | Purpose                                                                                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `apps/web/src/components/views/SoloView.tsx`                      | Chat-first layout: HudBar + NarrativeChat + GameLogDrawer. Manages play mode via game loop. |
| `apps/web/src/components/game/NarrativeChat.tsx`                  | The game surface — renders chat messages with inline tools. No PixelWindow wrapper.         |
| `apps/web/src/components/game/HudBar.tsx`                         | Top bar: party HP, time, location, clickable AUTO/PLAY toggle                               |
| `apps/web/src/components/interrupts/forms/SelectionForm.tsx`      | Compact selection with free-text fallback                                                   |
| `apps/web/src/app/api/chat/route.ts`                              | Chat API — trailing message fix (append "Continue." not strip)                              |
| `apps/web/server.ts`                                              | WS server — now subscribes to all game channels (agent, dice, combat, etc.)                 |
| `apps/web/src/server/game-loop/index.ts`                          | Game loop service — routes all action types, turn enforcement                               |
| `apps/web/src/server/game-loop/handlers.ts`                       | `routeActionToTool()` — maps typed actions to tool names (now exported and used)            |
| `apps/web/src/server/game-loop/auto-mode.ts`                      | Auto-mode tick loop — `decideNextAction()` via `generateObject()`                           |
| `apps/web/src/hooks/use-game-state-sync.ts`                       | Handles STATE_SYNC events for real-time state updates                                       |
| `apps/web/src/hooks/use-game-loop.ts`                             | Client hook for game loop WS actions                                                        |
| `apps/web/src/app/api/worlds/[worldId]/name-suggestions/route.ts` | Haiku-powered name generation                                                               |
| `apps/web/src/components/views/SoloSessionContent.tsx`            | Auto-start logic — detects fresh vs continued sessions                                      |

## Acceptance Criteria

- [ ] Fresh sessions open with a proper scene (not "Welcome back")
- [ ] Returning to an in-progress session resumes correctly
- [ ] Play mode toggle (AUTO/PLAY) starts/stops the server-side auto-mode tick loop
- [ ] Auto-mode generates narrative that appears in the chat
- [ ] Dice rolls, damage, and conditions appear in the Game Log drawer
- [ ] SelectionForm options are compact and readable, free-text option works
- [ ] Character name suggestions are thematic to the world
- [ ] All views render in 4:3 retro viewport
- [ ] Chat history is preserved across page refreshes
- [ ] No "assistant message prefill" errors

## Open Questions/Considerations

1. **Chat vs Game Loop for multiplayer**: Currently chat is the primary transport. For multiplayer, should player actions go through the game loop (EventBus → tools → state sync) instead of chat? The game loop has turn enforcement and state sync built in.

2. **EventBus events from chat route**: The chat route's `ToolContext` uses a real EventBus adapter, so tool emitters should publish events. But this hasn't been verified — if events don't show up in the Game Log, the EventBus singleton might not be shared between the API route and `server.ts` despite `Symbol.for()`.

3. **Auto-mode narrative delivery**: Auto-mode's narrator publishes `AGENT_NARRATION` to the `agent` channel. The WS subscription is now wired, but NarrativeLog (which listens for these) is no longer rendered. The chat view would need to receive auto-mode narrative somehow — either via the chat messages array or a separate inline display.

4. **Image generation**: The pixel-based image gen system exists but isn't wired into the chat flow yet. Scene images, character portraits, and item art should render inline in chat bubbles. The `showSceneImage` tool exists as a client tool.

5. **Turbo cache staleness**: `pnpm build` hits stale turbo cache after branch switches. Workaround: `rm -rf node_modules/.cache/turbo && pnpm build`. This needs a more permanent fix.

## Next Steps

1. **Test auto-mode end-to-end**: Toggle AUTO, verify the game loop ticks, tools execute, narrative appears
2. **Verify Game Log events**: Play through a session with dice rolls/combat, check if events populate the LOG drawer
3. **Test SelectionForm**: Make choices, use "type your own", verify responses flow correctly
4. **Test name generation**: Create a new character, verify Haiku generates thematic names
5. **Address auto-mode narrative in chat**: If auto-mode narrative doesn't appear in chat (since NarrativeLog is removed), need to pipe `AGENT_NARRATION` events into the chat messages or render them inline
6. **Image gen integration**: Wire `showSceneImage` and portrait tools to render inline in chat
7. **Multiplayer testing**: Open two tabs, verify real-time state sync and shared chat
