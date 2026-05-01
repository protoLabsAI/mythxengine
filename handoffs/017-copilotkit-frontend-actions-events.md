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
- [x] Implemented `useValidatedAction` wrapper for centralized Zod validation
- [x] Added `parseValidatedArray` with proper Zod schema validation (no unsafe casts)
- [x] Build passes

### Remaining

- [ ] Agent-side: Tools need to populate `pendingEvents` in state
- [ ] Agent-side: Agent needs to call frontend actions after tool execution
- [ ] WebSocket server needs to emit events from tools
- [ ] Testing with actual agent flow

## Technical Approach

### Event Flow Architecture

**Primary Path: CopilotKit Agent State Sync**

```
Agent → Tool → pendingEvents in state → CopilotKit sync → useAgentEventConsumer → GameStateContext
                                                                                       ↓
                                                                                  UI Components

Agent → Frontend Action → CopilotKit render → Game Event Card in Chat
```

**Fallback Path: WebSocket EventBus (for server-side events)**

```
Server → EventBus → WebSocket → useGameStateSync → GameStateContext
```

### Event Architecture Decision

**Primary: `useCoAgent` (CopilotKit agent state sync)**

- Used for all events originating from LangGraph agent execution
- Events flow through `pendingEvents` array in agent state
- Processed by `useAgentEventConsumer` hook
- Provides guaranteed delivery as part of agent state machine

**Fallback: `useGameStateSync` (WebSocket EventBus)**

- Used for server-initiated events not triggered by agent
- Examples: External API updates, admin broadcasts, time-based triggers
- Provides real-time updates independent of agent activity

**Deduplication Strategy:**
The `useAgentEventConsumer` hook tracks processed events using a composite key:

```typescript
const eventKey = `${event.type}-${event.timestamp}-${index}`;
```

This includes:

- Event type (e.g., "DICE_ROLLED")
- Timestamp (ISO string)
- Array index (for ordering within same timestamp)

For additional robustness, consider adding:

- Stable event IDs generated server-side
- Source tags ("agent" vs "websocket") to prevent cross-path duplicates

### Frontend Actions

The agent can call these actions to render rich UI components:

| Action                | Component           | Purpose                          |
| --------------------- | ------------------- | -------------------------------- |
| `showDiceRoll`        | DiceRollCard        | Animated dice display            |
| `showTestOutcome`     | TestOutcomeCard     | Test result with position/effect |
| `showAttackResult`    | AttackResultCard    | Attack with damage and HP bar    |
| `showCharacterUpdate` | CharacterUpdateCard | HP/condition changes             |
| `showStressChange`    | StressChangeCard    | Stress bar updates               |
| `showClockTick`       | ClockTickCard       | Clock progression                |

### Validated Action Pattern

All frontend actions now use a centralized `useValidatedAction` wrapper that:

1. Generates CopilotKit parameters from Zod schema
2. Validates args at runtime before rendering
3. Provides type-safe render function with validated data

```typescript
useValidatedAction({
  name: "showDiceRoll",
  description: "Display a dice roll result",
  schema: DiceRollSchema, // Zod schema with JSON array transforms
  paramDescriptions: { ... },
  render: (args, status) => <DiceRollCard {...args} status={status} />,
});
```

### Agent State Changes

```typescript
// packages/types/src/snapshots.ts - Discriminated union for type safety
export const GameEventForSyncSchema = z.union([
  CharacterUpdatedEventSchema,
  CombatEventSchema,
  TimeAdvancedEventSchema,
  ClockEventSchema,
  DamageTakenEventSchema,
  StressChangedEventSchema,
  DiceRolledEventSchema,
  TestResolvedEventSchema,
  GenericEventSchema, // Fallback
]);

// packages/agents/src/graph/state.ts - Accumulator with reset
pendingEvents: Annotation<GameEventForSync[]>({
  reducer: (current, incoming) => {
    // Empty array = reset signal
    if (Array.isArray(incoming) && incoming.length === 0) return [];
    return [...(current || []), ...incoming];
  },
  default: () => [],
}),
```

## Key Files and Documentation

| File                                             | Purpose                                            |
| ------------------------------------------------ | -------------------------------------------------- |
| `apps/web/src/components/game-events/`           | 6 game event card components                       |
| `apps/web/src/hooks/use-game-event-actions.tsx`  | CopilotKit action registration with Zod validation |
| `apps/web/src/hooks/use-agent-event-consumer.ts` | Agent state → GameStateContext bridge (primary)    |
| `apps/web/src/hooks/use-game-state-sync.ts`      | WebSocket → GameStateContext bridge (fallback)     |
| `apps/web/src/contexts/GameStateContext.tsx`     | Game state reducer with HP/stress update actions   |
| `packages/types/src/snapshots.ts`                | GameEventForSync discriminated union, AgentState   |
| `packages/agents/src/graph/state.ts`             | RPGAgentStateAnnotation with pendingEvents reset   |
| `packages/prompts/src/raw/deep-agent/system.md`  | Agent instructions for frontend actions            |
| `packages/tools/src/events/channels.ts`          | Event types (36+ types)                            |

## Acceptance Criteria

- [x] Build passes with no type errors related to this work
- [x] GlyphKit theming consistent across audited pages
- [x] Frontend actions registered and ready to receive agent calls
- [x] Event consumer hooks wired into session Client
- [x] Zod validation on all frontend action args (no unsafe casts)
- [ ] Agent successfully calls frontend actions after tool execution
- [ ] Dice rolls render as animated DiceRollCard instead of JSON
- [ ] Test outcomes show OutcomeCard with position/effect
- [ ] Attack results display damage and HP bar updates
- [ ] GameStateContext updates via pendingEvents from agent

## Open Questions/Considerations

1. **Event Clearing**: pendingEvents accumulates during agent execution. Use `createPendingEventsReset()` helper to clear after frontend processes events.

2. **Tool Integration**: Tools need to be updated to:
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
     payload: { expression, rolls, total },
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

## Known Issues

### PixelMotion Type Error

**TODO: Create GitHub issue to track this**

**Issue:** The `PixelMotion` component from `@mythxengine/mythx-theme/motion` doesn't properly accept the `type` prop when rendering as a button element.

**Affected Components:**

- `DashboardTabs.tsx` - Uses `<PixelMotion as="button" type="button" ...>`
- `JoinCodeInput.tsx` - Uses `<PixelMotion as="button" type="submit" ...>`
- `WorldFilters.tsx` - Uses `<PixelMotion as="button" type="button" ...>`

**Proposed Solutions:**

1. Update `PixelMotion` type definitions for polymorphic component pattern
2. Add explicit type overloads for common `as` values (button, a, div)
3. Use a wrapper component that forwards button props

**Workaround:** Currently using `type="button"` anyway; TypeScript warns but runtime works correctly.
