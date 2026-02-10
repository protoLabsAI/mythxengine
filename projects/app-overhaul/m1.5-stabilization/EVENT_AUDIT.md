# Phase 1 Item 2: Event Pipeline Audit & Consolidation

**Status**: In Progress
**Complexity**: Medium
**Duration**: 1-2 days

---

## Current Dual-Path Problem

### Path 1: CopilotKit Path (eventCollector)
- **Mechanism**: Tools emit events to eventCollector during execution
- **Transfer**: After agent.invoke(), code calls agent.drainEvents() to extract accumulated events
- **Frontend**: useAgentEventConsumer listens to state.pendingEvents and processes them
- **Events Carried**: DAMAGE_TAKEN, STRESS_CHANGED, CHARACTER_UPDATED, TIME_ADVANCED, CLOCK_TICKED, etc.

### Path 2: WebSocket Path (eventBus)
- **Mechanism**: Tools emit events to eventBus, which broadcasts to WebSocket subscribers
- **Transfer**: Real-time via WebSocket
- **Frontend**: useGameStateSync subscribes to channels and processes events
- **Events Carried**: CHARACTER_UPDATED, DAMAGE_DEALT, TIME_ADVANCED, CLOCK_TICKED

### The Mismatch
```
STRESS_CHANGED:
  ✓ Emitted to eventBus → GameChannels.character(sessionId)
  ✓ BUT useGameStateSync doesn't listen for it on :character channel
  ✓ Only comes through CopilotKit path (eventCollector)

DAMAGE_TAKEN:
  ✓ Emitted to eventBus → GameChannels.combat(sessionId)
  ✓ BUT useGameStateSync only listens for [COMBAT_STARTED, COMBAT_ENDED, TURN_ADVANCED, DAMAGE_DEALT]
  ✓ Only comes through CopilotKit path (eventCollector)

DAMAGE_DEALT:
  ✓ Emitted to eventBus → GameChannels.combat(sessionId)
  ✓ useGameStateSync listens for it
  ✓ ONLY on WebSocket path, not in CopilotKit path
```

---

## Root Cause Analysis

**Why this exists:**
1. CopilotKit state streaming has a known bug: on tool calls, state sync breaks
2. So eventCollector was added as a workaround: collect events during tool execution, drain them after
3. The WebSocket path was always the "real" path, but wasn't kept in sync with CopilotKit path
4. Now two different event sets are on two different paths, causing state inconsistency

**Why it's a problem:**
1. Frontend never gets a consistent view of game state
2. STRESS_CHANGED only syncs via CopilotKit (unreliable on tool calls)
3. DAMAGE_TAKEN only syncs via CopilotKit (unreliable on tool calls)
4. DAMAGE_DEALT only syncs via WebSocket (works, but isolated from stress/character updates)
5. Phase 2 requires stable WebSocket-only architecture for SoloView

---

## Consolidation Plan

### Step 1: Add Missing Event Handlers to useGameStateSync

**File**: `apps/web/src/hooks/use-game-state-sync.ts`

Add handlers for:
- `STRESS_CHANGED` on `:character` channel
- `DAMAGE_TAKEN` on `:combat` channel
- `TRAUMA_GAINED` on `:character` channel

### Step 2: Verify Event Emission

Verify that tools emit events to the correct channels:
- `emitStressChanged()` → GameChannels.character(sessionId) ✓
- `emitCombatEvent(DAMAGE_TAKEN)` → GameChannels.combat(sessionId) ✓
- `emitTraumaGained()` → GameChannels.character(sessionId) ✓

All are already correct in packages/tools/src/events/emitters.ts

### Step 3: Remove eventCollector Dependency

**Files**:
- `packages/agents/src/rpg-deep-agent.ts` - drainEvents() and eventCollector creation
- `packages/agents/src/graph/state.ts` - pendingEvents field
- `apps/web/src/hooks/use-agent-event-consumer.ts` - entire file (deprecate)

**Action**: Remove pendingEvents accumulation. All events go through WebSocket only.

### Step 4: Deprecate useAgentEventConsumer

**File**: `apps/web/src/hooks/use-agent-event-consumer.ts`

Stop using this hook. Frontend now relies solely on useGameStateSync for game state.

---

## Event Type Mapping

### Events by Channel and Current Status

#### `session:{id}:character` - Character Updates
| Event | Current Path | Status | Handler Needed |
|-------|-----------|--------|-----------------|
| CHARACTER_UPDATED | Both | ✓ | useGameStateSync✓ |
| STRESS_CHANGED | CopilotKit only | ✗ | useGameStateSync✗ |
| TRAUMA_GAINED | CopilotKit only | ✗ | useGameStateSync✗ |

#### `session:{id}:combat` - Combat Updates
| Event | Current Path | Status | Handler Needed |
|-------|-----------|--------|-----------------|
| COMBAT_STARTED | Both | ✓ | useGameStateSync✓ |
| COMBAT_ENDED | Both | ✓ | useGameStateSync✓ |
| TURN_ADVANCED | Both | ✓ | useGameStateSync✓ |
| DAMAGE_DEALT | WebSocket only | ✗ | useGameStateSync✓ |
| DAMAGE_TAKEN | CopilotKit only | ✗ | useGameStateSync✗ |

#### `session:{id}:state` - State Changes
| Event | Current Path | Status | Handler Needed |
|-------|-----------|--------|-----------------|
| TIME_ADVANCED | Both | ✓ | useGameStateSync✓ |
| CLOCK_TICKED | Both | ✓ | useGameStateSync✓ |
| CLOCK_STARTED | Both | ✓ | useGameStateSync✓ |
| SNAPSHOT_UPDATED | Both | ✓ | useGameStateSync✓ |
| STAGE_CHANGED | WebSocket | ✓ | useGameStateSync✓ |

#### `session:{id}:interrupt` - Interrupt Flow
| Event | Current Path | Status |
|-------|-----------|--------|
| INTERRUPT_REQUEST | WebSocket | ✓ |
| INTERRUPT_RESPONSE | WebSocket | ✓ |

#### `session:{id}:dice` - Dice/Test Events
| Event | Current Path | Status |
|-------|-----------|--------|
| DICE_ROLLED | WebSocket | ✓ |
| TEST_RESOLVED | WebSocket | ✓ |
| CUSTOM_TEST_RESOLVED | WebSocket | ✓ |

---

## Implementation Checklist

### Phase A: Add Missing Event Handlers (no breaking changes)

- [ ] **A1**: Add STRESS_CHANGED handler to useGameStateSync (`:character` channel)
  - Extract stress value and maxStress
  - Dispatch UPDATE_CHARACTER_STRESS action

- [ ] **A2**: Add DAMAGE_TAKEN handler to useGameStateSync (`:combat` channel)
  - Extract HP info
  - Dispatch UPDATE_COMBAT action

- [ ] **A3**: Add TRAUMA_GAINED handler to useGameStateSync (`:character` channel)
  - Update character trauma list
  - Dispatch UPDATE_CHARACTER action

- [ ] **A4**: Test that all three events now sync through WebSocket
  - Run stress/resist-consequence tool → verify STRESS_CHANGED appears in frontend state
  - Run apply-damage tool → verify DAMAGE_TAKEN appears in frontend state
  - Trigger trauma → verify TRAUMA_GAINED appears in frontend state

### Phase B: Remove eventCollector (breaking change, but small scope)

- [ ] **B1**: Remove pendingEvents field from RPGAgentStateAnnotation
  - Delete lines 126-141 in `packages/agents/src/graph/state.ts`
  - Delete createPendingEventsReset() helper (lines 148-150)

- [ ] **B2**: Remove eventCollector from rpg-deep-agent.ts
  - Delete lines 292-293 (eventCollector creation)
  - Delete drainEvents() method (lines 391-393)
  - Keep eventBus parameter but require it (don't create default)

- [ ] **B3**: Verify MCP server still works
  - MCP server always passes real eventBus (WebSocket EventBus), never eventCollector
  - No change needed there

- [ ] **B4**: Test agent invocation
  - Invoke agent with message that uses tools
  - Verify events appear in WebSocket subscribers
  - Verify NO events in pending state

### Phase C: Deprecate useAgentEventConsumer (can do later, for cleanup)

- [ ] **C1**: Remove useAgentEventConsumer import from components using it
  - Find all files importing use-agent-event-consumer.ts
  - Replace with useGameStateSync(sessionId)

- [ ] **C2**: Delete use-agent-event-consumer.ts once all imports removed
  - File becomes unused
  - All event handling now in useGameStateSync

### Phase D: Testing

- [ ] **D1**: Full game state sync test
  - Create session
  - Start combat
  - Attack (triggers DAMAGE_DEALT, CHARACTER_UPDATED)
  - Verify state updates
  - Verify no stale data

- [ ] **D2**: Stress mechanic test
  - Apply stress to character
  - Verify stress syncs immediately
  - Push roll (costs stress)
  - Verify new stress displays in UI

- [ ] **D3**: No regressions
  - pnpm tsgo --noEmit
  - pnpm test
  - pnpm build
  - All passing

---

## Risk Assessment

**Low Risk** - Adding new handlers to useGameStateSync is additive, no breaking changes

**Medium Risk** - Removing eventCollector affects agent initialization, but well-isolated

**Mitigation**:
1. Add handlers first (A1-A4), test thoroughly before removing
2. MCP server tests ensure backend still works
3. Agent tests ensure invocation still works
4. Frontend integration test ensures WebSocket delivery

---

## Files to Modify

### Frontend (Low risk - additive)
- `apps/web/src/hooks/use-game-state-sync.ts` - Add event handlers

### Backend (Medium risk - removal)
- `packages/agents/src/graph/state.ts` - Remove pendingEvents field
- `packages/agents/src/rpg-deep-agent.ts` - Remove eventCollector

### Cleanup (Later)
- `apps/web/src/hooks/use-agent-event-consumer.ts` - Deprecate

---

## Success Criteria

✓ STRESS_CHANGED events sync to frontend via WebSocket
✓ DAMAGE_TAKEN events sync to frontend via WebSocket
✓ TRAUMA_GAINED events sync to frontend via WebSocket
✓ No eventCollector in agent code
✓ No pendingEvents in agent state
✓ useAgentEventConsumer no longer used
✓ All events on single WebSocket path
✓ TypeScript: no errors
✓ Tests: all passing
✓ Build: clean

---

## Handoff to Phase 2

After this completes, Phase 2 can assume:
- **All game state events sync via WebSocket only**
- **No CopilotKit state sync (only for frontend UI controls)**
- **Predictable, deterministic event delivery**
- **Ready for SoloView session route switch**
