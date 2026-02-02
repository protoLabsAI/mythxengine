# Handoff: CopilotKit Frontend Actions & Event Sync

**Date**: 2026-02-02
**Handoff Number**: 017

---

## Overview/Summary

Implemented CopilotKit frontend actions for structured game event rendering, GlyphKit UI audit, and event synchronization between the LangGraph agent and frontend. The tool ecosystem has 80+ tools emitting 36+ event types, and this work bridges the gap between tool execution and UI rendering.

## Background/Context

### Problem Statement
- Tool results were filtered from chat via `isToolResult()` but not rendered nicely
- Frontend actions were limited to only `showSuggestions` and `confirmAction`
- GameStateContext only did HTTP fetch, didn't subscribe to real-time events
- MCP uses `nullEventBus` (no-op); LangGraph agents run in separate deployment

### Solution Approach
1. Create CopilotKit frontend actions for rich tool result rendering
2. Add `pendingEvents` to agent state for event synchronization
3. Implement event consumer hooks for agent state → GameStateContext
4. Add WebSocket event subscriptions for real-time updates

## Current State

### Completed
- [x] GlyphKit UI audit for main pages (landing, generate, session)
- [x] Created 6 game event card components (DiceRoll, TestOutcome, AttackResult, CharacterUpdate, StressChange, ClockTick)
- [x] Created `useGameEventActions` hook registering 6 CopilotKit frontend actions
- [x] Added `pendingEvents` to AgentState type and RPGAgentStateAnnotation
- [x] Created `useAgentEventConsumer` hook for agent state → GameStateContext
- [x] Created `useGameStateSync` hook for WebSocket → GameStateContext
- [x] Updated agent system prompt with frontend action documentation
- [x] Build passes

### Remaining
- [ ] Agent-side: Tools need to populate `pendingEvents` in state
- [ ] Agent-side: Agent needs to call frontend actions after tool execution
- [ ] WebSocket server needs to emit events from tools
- [ ] Testing with actual agent flow

## Technical Approach

### Event Flow Architecture
```
Agent → Tool → pendingEvents in state → CopilotKit sync → useAgentEventConsumer → GameStateContext
                                                                                       ↓
                                                                                  UI Components

Agent → Frontend Action → CopilotKit render → Game Event Card in Chat
```

### Frontend Actions
The agent can call these actions to render rich UI components:

| Action | Component | Purpose |
|--------|-----------|---------|
| `showDiceRoll` | DiceRollCard | Animated dice display |
| `showTestOutcome` | TestOutcomeCard | Test result with position/effect |
| `showAttackResult` | AttackResultCard | Attack with damage and HP bar |
| `showCharacterUpdate` | CharacterUpdateCard | HP/condition changes |
| `showStressChange` | StressChangeCard | Stress bar updates |
| `showClockTick` | ClockTickCard | Clock progression |

### Agent State Changes
```typescript
// packages/types/src/snapshots.ts
export const GameEventForSyncSchema = z.object({
  type: z.string(),
  timestamp: z.string(),
  payload: z.record(z.unknown()),
});

// Added to AgentStateSchema:
pendingEvents: z.array(GameEventForSyncSchema).optional(),

// packages/agents/src/graph/state.ts - uses accumulator pattern
pendingEvents: Annotation<GameEventForSync[]>({
  reducer: (current, incoming) => [...(current || []), ...incoming],
  default: () => [],
}),
```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/components/game-events/` | 6 game event card components |
| `apps/web/src/hooks/use-game-event-actions.ts` | CopilotKit action registration |
| `apps/web/src/hooks/use-agent-event-consumer.ts` | Agent state → GameStateContext bridge |
| `apps/web/src/hooks/use-game-state-sync.ts` | WebSocket → GameStateContext bridge |
| `packages/types/src/snapshots.ts` | GameEventForSync type, AgentState with pendingEvents |
| `packages/agents/src/graph/state.ts` | RPGAgentStateAnnotation with pendingEvents |
| `packages/prompts/src/raw/deep-agent/system.md` | Agent instructions for frontend actions |
| `packages/tools/src/events/channels.ts` | Event types (36+ types) |

## Acceptance Criteria

- [x] Build passes with no type errors related to this work
- [x] GlyphKit theming consistent across audited pages
- [x] Frontend actions registered and ready to receive agent calls
- [x] Event consumer hooks wired into session Client
- [ ] Agent successfully calls frontend actions after tool execution
- [ ] Dice rolls render as animated DiceRollCard instead of JSON
- [ ] Test outcomes show OutcomeCard with position/effect
- [ ] Attack results display damage and HP bar updates
- [ ] GameStateContext updates via pendingEvents from agent

## Open Questions/Considerations

1. **Event Deduplication**: `useAgentEventConsumer` tracks processed events by `type-timestamp` key. May need more robust deduplication if agent sends same event multiple times.

2. **Event Clearing**: pendingEvents accumulates during agent execution. Consider clearing mechanism after frontend processes events.

3. **WebSocket vs Agent State**: Two paths for events:
   - Agent state sync (via CopilotKit `useCoAgent`)
   - WebSocket EventBus (via `useGameStateSync`)

   Current implementation uses both, which provides redundancy but may cause duplicate updates.

4. **Tool Integration**: Tools need to be updated to:
   - Add events to pendingEvents in state
   - Call corresponding frontend actions

   This could be automated with a wrapper or done manually per tool.

## Next Steps

1. **Update tool handlers** to add events to `pendingEvents` in agent state:
   ```typescript
   // In tool handler after execution
   state.pendingEvents.push({
     type: "DICE_ROLLED",
     timestamp: new Date().toISOString(),
     payload: { expression, rolls, total }
   });
   ```

2. **Agent prompt behavior** - ensure agent calls frontend actions:
   ```
   After calling roll_dice, call showDiceRoll action with the results
   ```

3. **Test end-to-end** with actual agent interaction:
   - Start session
   - Request dice roll
   - Verify DiceRollCard renders in chat
   - Verify GameStateContext updates

4. **WebSocket server integration** - ensure tools emit to EventBus when running in contexts with real EventBus (not nullEventBus)

## Pre-existing Issues

The following type errors exist but are unrelated to this work:
- `PixelMotion` components don't accept `type="button"` prop (affects DashboardTabs, JoinCodeInput, WorldFilters)

These should be fixed by updating the mythx-theme PixelMotion types or using a different component pattern for buttons.
