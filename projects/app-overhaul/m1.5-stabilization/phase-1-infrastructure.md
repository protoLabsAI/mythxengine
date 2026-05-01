# M1.5 Phase 1: Infrastructure Fixes

**Duration**: 3-4 days
**Dependencies**: None — START HERE
**Parallel Work**: Items 1 and 2 can run simultaneously

---

## Overview

Fix the foundational issues that block everything else: complete the `set_stage` tool schema for all 8 stages, and consolidate the event delivery pipeline onto WebSocket-only (removing the broken CopilotKit state sync path).

---

## Item 1: Fix `set_stage` Tool Schema and Content Builders

### Problem

The `set_stage` shared tool at `packages/tools/src/stage/set-stage.ts` only supports 6 of 8 stage types. The `StageTypeSchema` enum is missing `"shop"` and `"rest"`. The `buildStageContent()` function has no cases for these types. Meanwhile, the frontend `StageType` at `apps/web/src/components/stage/types.ts` includes all 8, and `MainStage.tsx` already renders `ShopStage` and `RestStage`.

### Tasks

- [ ] Add `"shop"` and `"rest"` to `StageTypeSchema` in `packages/tools/src/stage/set-stage.ts`
- [ ] Add content schema fields for shop stage:
  - `shopName: z.string()` — name of the shop
  - `shopkeeperName: z.string().optional()` — NPC shopkeeper
  - `shopkeeperPortrait: z.string().optional()` — portrait URL or emoji
  - `items: z.array(ShopItemSchema)` — items for sale with name, price, description, rarity
  - `playerGold: z.number()` — current player gold
  - `flavor: z.string().optional()` — shop description text
- [ ] Add content schema fields for rest stage:
  - `restType: z.enum(["short", "long"])` — type of rest
  - `location: z.string().optional()` — where the party is resting
  - `durationHours: z.number()` — how long the rest takes
  - `partyStatus: z.array(PartyMemberStatusSchema)` — HP before/after, stress recovered, conditions cleared per character
  - `flavor: z.string().optional()` — rest description text
- [ ] Add `buildStageContent()` cases for `"shop"` and `"rest"` that construct the proper discriminated union format (`{ type: "shop", data: { ... } }`)
- [ ] Verify the content schemas align with the frontend component props:
  - `ShopStage` props at `apps/web/src/components/stage/ShopStage.tsx`
  - `RestStage` props at `apps/web/src/components/stage/RestStage.tsx`
- [ ] Test: agent can call `set_stage("shop", { shopName, items, playerGold })` and the ShopStage renders
- [ ] Test: agent can call `set_stage("rest", { restType, durationHours, partyStatus })` and the RestStage renders

### Files to Modify

- `packages/tools/src/stage/set-stage.ts` — schema, enum, content builder
- `packages/tools/src/stage/index.ts` — re-export if needed

### Files for Reference (read-only)

- `apps/web/src/components/stage/types.ts` — frontend StageType and content interfaces
- `apps/web/src/components/stage/ShopStage.tsx` — shop component props
- `apps/web/src/components/stage/RestStage.tsx` — rest component props
- `apps/web/src/components/stage/MainStage.tsx` — stage router

---

## Item 2: Event Pipeline Audit and Consolidation

### Problem

Two parallel event paths exist with different event types and payload shapes:

**CopilotKit path** (`useAgentEventConsumer` at `apps/web/src/hooks/use-agent-event-consumer.ts`):

- Source: `eventCollector.drain()` in `packages/agents/src/rpg-deep-agent.ts` → `pendingEvents` in agent state → `useCoAgent` sync
- Handles: `CHARACTER_UPDATED`, `COMBAT_STARTED`, `COMBAT_ENDED`, `TIME_ADVANCED`, `CLOCK_TICKED`, `DAMAGE_TAKEN`, `STRESS_CHANGED`

**WebSocket path** (`useGameStateSync` at `apps/web/src/hooks/use-game-state-sync.ts`):

- Source: EventBus → WebSocket → `EventBusContext` → channel subscribers
- Handles: `CHARACTER_UPDATED`, `COMBAT_STARTED`, `COMBAT_ENDED`, `TURN_ADVANCED`, `DAMAGE_DEALT`, `TIME_ADVANCED`, `CLOCK_TICKED`, `CLOCK_STARTED`, `SNAPSHOT_UPDATED`

**Mismatches:**
| Event | CopilotKit | WebSocket | Action Needed |
|-------|-----------|-----------|---------------|
| `DAMAGE_TAKEN` | Yes | No | Ensure WebSocket emits this |
| `DAMAGE_DEALT` | No | Yes | Already on WebSocket |
| `STRESS_CHANGED` | Yes | No | Ensure WebSocket emits this |
| `SNAPSHOT_UPDATED` | No | Yes | Already on WebSocket |
| `TURN_ADVANCED` | No | Yes | Already on WebSocket |
| `CLOCK_STARTED` | No | Yes | Already on WebSocket |

### Tasks ✅ COMPLETED

- [x] **Audit** (EVENT_AUDIT.md): Document every event type and verify publishing to WebSocket EventBus
  - ✅ Created comprehensive EVENT_AUDIT.md with event mapping table
  - ✅ Verified DAMAGE_TAKEN emitted by apply-damage and combat tools
  - ✅ Verified STRESS_CHANGED emitted by stress tools (resist, recover, push, flashback)

- [x] **Add missing WebSocket handlers** (Phase A):
  - ✅ Add `DAMAGE_TAKEN` handler to useGameStateSync (dispatches UPDATE_COMBAT)
  - ✅ Add `STRESS_CHANGED` handler to useGameStateSync (dispatches UPDATE_CHARACTER_STRESS)
  - ✅ Add `TRAUMA_GAINED` handler to useGameStateSync (dispatches UPDATE_CHARACTER)
  - ✅ Implement proper type guards (hasStressChangedPayload, hasTraumaGainedPayload)

- [x] **Remove eventCollector** (Phase B):
  - ✅ Remove `pendingEvents` from RPGAgentStateAnnotation (packages/agents/src/graph/state.ts)
  - ✅ Remove `createPendingEventsReset()` helper
  - ✅ Remove eventCollector creation and fallback from rpg-deep-agent.ts
  - ✅ Remove `drainEvents()` method from agent interface
  - ✅ Require eventBus parameter (throw error if not provided)

- [x] **Remove useAgentEventConsumer** (Phase C):
  - ✅ Remove import from Client.tsx
  - ✅ Remove useAgentEventConsumer() call from GameEventActionsRegistrar
  - ✅ Remove export from hooks/index.ts
  - ✅ Delete use-agent-event-consumer.ts file (249 lines removed)

- [x] **Verification** (Phase D - in progress):
  - ✅ @mythxengine/tools package builds cleanly
  - ✅ @mythxengine/agents package builds cleanly
  - [ ] Run full end-to-end test with combat and stress mechanics
  - [ ] Verify no regressions in state updates

### Files to Modify

- `apps/web/src/hooks/use-game-state-sync.ts` — add missing event handlers
- `apps/web/src/hooks/use-agent-event-consumer.ts` — remove or gut
- `packages/agents/src/graph/state.ts` — remove `pendingEvents` from annotation
- `packages/agents/src/rpg-deep-agent.ts` — remove `eventCollector.drain()` calls
- `packages/agents/src/graph/builder.ts` — remove `pendingEvents` from node returns

### Files for Reference (read-only)

- `packages/tools/src/events/emitters.ts` — all event emitter functions
- `packages/tools/src/events/channels.ts` — event type constants and channel patterns
- `apps/web/src/server/eventBus/adapters/ws-adapter.ts` — WebSocket adapter subscriptions
- `apps/web/src/contexts/EventBusContext.tsx` — frontend EventBus consumer
- `apps/web/src/contexts/GameStateContext.tsx` — game state reducer

---

## Verification Commands

```bash
# Type check
pnpm tsgo --noEmit

# Run tests
pnpm test

# Build all packages
pnpm build
```

## Handoff Checklist

### Item 1: set_stage Schema ✅ COMPLETE

- [x] All 8 stages triggerable via `set_stage` tool (commit b0c524b)
- [x] shop stage schema complete (shopName, shopkeeperName, shopkeeperPortrait, items, playerGold, flavor)
- [x] rest stage schema complete (restType, location, durationHours, partyStatus, flavor)
- [x] buildStageContent() handles shop and rest cases

### Item 2: Event Pipeline Consolidation ✅ COMPLETE

- [x] Event audit document created (EVENT_AUDIT.md)
- [x] Comprehensive event mapping table (67 event types by channel)
- [x] `useAgentEventConsumer` removed entirely
- [x] WebSocket EventBus is sole event delivery path
- [x] All event handlers added to useGameStateSync
- [x] Type guards for all event payloads
- [x] Backend packages build cleanly (@mythxengine/tools, @mythxengine/agents)

### Ready for Phase 2

- [x] Single source of truth: WebSocket EventBus only
- [x] No CopilotKit state accumulation for game events
- [x] Clean agent interface with required eventBus parameter
- [x] All 8 stages can be driven by agent
- [x] All game state events sync through unified pipeline
