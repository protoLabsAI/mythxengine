> **ARCHIVED 2026-06-10** — CopilotKit/LangGraph-transport pipeline audit (2026-02-10); that transport was removed in the AI SDK migration. Superseded by `docs/dev/langgraph/chat-architecture.md` and, for the play surface, `docs/frame-loop-design.md`.

# MythxEngine: UX → Agent → Event Flow Audit

**Date:** 2026-02-10
**Scope:** Full pipeline from user interaction through CopilotKit transport to LangGraph agent to WebSocket events to UI rendering

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              BROWSER (React)                                │
│                                                                             │
│  ┌──────────────┐    ┌──────────────────┐    ┌────────────────────────────┐ │
│  │  CommandBar   │───▶│ SoloSessionContent│───▶│   CopilotKit Transport    │ │
│  │  Stage CBs    │    │   (orchestrator)  │    │  useAgent().addMessage()  │ │
│  │  InterruptForms│   │                  │    │  useAgent().runAgent()    │ │
│  └──────────────┘    └──────────────────┘    └──────────┬─────────────────┘ │
│                                                          │                   │
│  ┌───────────────────────────────────────────────────────┼──────────────────┐│
│  │                    WebSocket EventBus                  │                  ││
│  │  EventBusContext ◀─── ws://server/events ◀────────────┼──────────────────┘│
│  │       │                                               │                   │
│  │  ┌────┴─────────────┬────────────────┐                │                   │
│  │  │                  │                │                │                   │
│  │  ▼                  ▼                ▼                │                   │
│  │ useGameStateSync  useGameEventFeed  InterruptProvider  │                   │
│  │  │                  │                │                │                   │
│  │  ▼                  ▼                ▼                │                   │
│  │ GameStateContext  GameEventFeed    InterruptOverlay    │                   │
│  │ (characters,      (dice, combat,   (forms for         │                   │
│  │  combat, time,     stress cards)    player decisions)  │                   │
│  │  clocks)                                              │                   │
│  └───────────────────────────────────────────────────────┘                   │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────────┐│
│  │                         StageContext                                     ││
│  │  ◀── STAGE_CHANGED events from agent                                    ││
│  │  Renders: WelcomeStage | NarrativeStage | DialogueStage | MediaStage    ││
│  │           CombatStage | RollStage | ShopStage | RestStage               ││
│  └──────────────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────────────┘
                              │ HTTPS
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           SERVER (Next.js API)                              │
│                                                                             │
│  /api/copilotkit ──▶ CopilotKit Runtime ──▶ LangGraph Cloud                │
│                                                                             │
│  /api/tools/execute ──▶ Shared tools (file sessions, event emission)       │
│                                                                             │
│  WebSocket Server ──▶ Broadcasts events to connected clients               │
│  (server/websocket/)    Role-based routing (GM / player / shared)          │
└─────────────────────────────────────────────────────────────────────────────┘
                              │ HTTPS
                              ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       LANGGRAPH CLOUD (Agent)                               │
│                                                                             │
│  rpgAgent (packages/agents/)                                                │
│    │                                                                        │
│    ├── Receives: [PLAYER:ACTION], [SYSTEM:START], [STAGE:*] messages       │
│    ├── Reads: useCopilotReadable context (sessionId, worldId)              │
│    │                                                                        │
│    ├── Calls tools via /api/tools/execute:                                 │
│    │   ├── set_stage()      → emits STAGE_CHANGED on state channel         │
│    │   ├── send_interrupt() → emits INTERRUPT_REQUEST on interrupt channel  │
│    │   ├── roll_test()      → emits DICE_ROLLED + TEST_RESOLVED on dice    │
│    │   ├── attack()         → emits DAMAGE_DEALT on combat channel         │
│    │   ├── tick_clock()     → emits CLOCK_TICKED on state channel          │
│    │   ├── update_char()    → emits CHARACTER_UPDATED on character channel  │
│    │   └── push_roll() etc  → emits STRESS_CHANGED on character channel    │
│    │                                                                        │
│    └── ZERO text output (all communication via tools)                       │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Sequence Diagrams

### 1. Player Types a Command

```
Player          CommandBar       SoloView       SoloSession      CopilotKit       LangGraph
  │                │                │               │                │               │
  │─ type "attack" │                │               │                │               │
  │─ press Enter ──▶                │               │                │               │
  │                │── onAction ───▶│               │                │               │
  │                │                │── onAction ──▶│               │                │
  │                │                │               │                │               │
  │                │                │               │── addMessage ─▶│               │
  │                │                │               │  [PLAYER:ACTION]│               │
  │                │                │               │  attack         │               │
  │                │                │               │                │               │
  │                │                │               │── runAgent() ─▶│── process ───▶│
  │                │                │               │                │               │
  │                │                │               │                │    ┌──────────┤
  │                │                │               │                │    │ Agent    │
  │                │                │               │                │    │ calls    │
  │                │                │               │                │    │ tools... │
  │                │                │               │                │    └──────────┤
```

### 2. Agent Calls set_stage() → UI Updates

```
LangGraph       /api/tools       set_stage tool    EventBus        WebSocket       StageContext
  │                │                │                │                │               │
  │── set_stage ──▶│               │                │                │               │
  │  (narrative)   │── execute ───▶│               │                │               │
  │                │               │                │                │               │
  │                │               │── emit ───────▶│               │               │
  │                │               │  STAGE_CHANGED  │               │               │
  │                │               │  channel:        │               │               │
  │                │               │  session:X:state │               │               │
  │                │               │                │── broadcast ──▶│               │
  │                │               │                │  (WebSocket)   │               │
  │                │               │                │                │── event ─────▶│
  │                │               │                │                │               │
  │                │               │                │                │  dispatch:     │
  │                │               │                │                │  SET_STAGE     │
  │                │               │                │                │  {type:"narrative",
  │                │               │                │                │   data:{title,text}}
  │                │               │                │                │               │
  │                │               │                │                │      ┌────────┤
  │                │               │                │                │      │MainStage
  │                │               │                │                │      │renders
  │                │               │                │                │      │Narrative
  │                │               │                │                │      │Stage
  │                │               │                │                │      └────────┤
```

### 3. Agent Calls roll_test() → Event Feed Updates

```
LangGraph       /api/tools       roll_test tool    EventBus        WebSocket       GameEventFeed
  │                │                │                │                │               │
  │── roll_test ──▶│               │                │                │               │
  │                │── execute ───▶│               │                │               │
  │                │               │── emit ───────▶│               │               │
  │                │               │  DICE_ROLLED    │               │               │
  │                │               │  channel:        │               │               │
  │                │               │  session:X:dice  │               │               │
  │                │               │                │── broadcast ──▶│               │
  │                │               │── emit ───────▶│               │               │
  │                │               │  TEST_RESOLVED  │── broadcast ──▶               │
  │                │               │  channel:        │               │               │
  │                │               │  session:X:dice  │               │── event ─────▶│
  │                │               │                │                │               │
  │                │               │                │                │  useGameEvent  │
  │                │               │                │                │  Feed adds to  │
  │                │               │                │                │  events array  │
  │                │               │                │                │      ┌────────┤
  │                │               │                │                │      │DiceRoll│
  │                │               │                │                │      │Card +  │
  │                │               │                │                │      │TestOut │
  │                │               │                │                │      │comeCard│
  │                │               │                │                │      └────────┤
```

### 4. Agent Sends Interrupt → Player Responds

```
LangGraph       /api/tools     send_interrupt     EventBus       InterruptCtx     Player
  │                │                │                │                │               │
  │──send_interrupt▶               │                │                │               │
  │ (PUSH_ROLL)    │── execute ───▶│               │                │               │
  │                │               │── emit ───────▶│               │               │
  │                │               │ INTERRUPT_REQ   │               │               │
  │                │               │ session:X:      │               │               │
  │                │               │  interrupt      │── ws event ──▶│               │
  │                │               │                │                │               │
  │                │               │                │                │── show form ──▶│
  │                │               │                │                │  PushRollForm  │
  │                │               │                │                │               │
  │                │               │                │                │◀── submit ────│
  │                │               │                │                │  {accept:true, │
  │                │               │                │                │   stress:2}    │
  │                │               │                │                │               │
  │                │               │                │◀── emit ──────│               │
  │                │               │                │ INTERRUPT_RESP  │               │
  │◀── response ───┼───────────────┼────────────────│                │               │
  │                │               │                │                │               │
  │ (continues     │               │                │                │               │
  │  processing)   │               │                │                │               │
```

### 5. Auto-Start on Session Load

```
Browser          SoloSession      GameStateCtx     useRpgAgent      CopilotKit      LangGraph
  │                │                │                │                │               │
  │── navigate ───▶│               │                │                │               │
  │  /world/X/     │               │                │                │               │
  │  session/Y     │               │                │                │               │
  │                │── fetch ──────▶│               │                │               │
  │                │  GET /api/     │               │                │               │
  │                │  sessions/Y    │               │                │               │
  │                │                │               │                │               │
  │                │◀── snapshot ──│               │                │               │
  │                │  {characters,  │               │                │               │
  │                │   combat,time} │               │                │               │
  │                │                │               │                │               │
  │                │ (useEffect     │               │                │               │
  │                │  triggers when │               │                │               │
  │                │  lastUpdated   │               │                │               │
  │                │  !== null)     │               │                │               │
  │                │                │               │                │               │
  │                │── addMessage ──┼───────────────▶│               │               │
  │                │  [SYSTEM:START]│               │                │               │
  │                │  session=Y     │               │                │               │
  │                │  world=X       │               │── runAgent() ─▶│── process ───▶│
  │                │  new_session=  │               │                │               │
  │                │  true/false    │               │                │               │
```

---

## WebSocket Channel Map

| Channel Pattern          | Event Types       | Producer (Tool)            | Consumer (Hook)                    |
| ------------------------ | ----------------- | -------------------------- | ---------------------------------- |
| `session:{id}:dice`      | DICE_ROLLED       | roll_dice, roll_test       | useGameEventFeed                   |
| `session:{id}:dice`      | TEST_RESOLVED     | roll_test                  | useGameEventFeed                   |
| `session:{id}:combat`    | DAMAGE_DEALT      | attack                     | useGameEventFeed, useGameStateSync |
| `session:{id}:combat`    | COMBAT_STARTED    | start_combat               | useGameStateSync                   |
| `session:{id}:combat`    | COMBAT_ENDED      | end_combat                 | useGameStateSync                   |
| `session:{id}:character` | CHARACTER_UPDATED | update_character           | useGameStateSync                   |
| `session:{id}:character` | STRESS_CHANGED    | push_roll, resist, recover | useGameEventFeed, useGameStateSync |
| `session:{id}:character` | TRAUMA_GAINED     | (stress overflow)          | useGameStateSync                   |
| `session:{id}:state`     | STAGE_CHANGED     | set_stage                  | StageContext                       |
| `session:{id}:state`     | CLOCK_TICKED      | tick_clock, auto-tick      | useGameEventFeed, useGameStateSync |
| `session:{id}:state`     | SNAPSHOT_UPDATED  | _(never emitted)_          | useGameStateSync _(dead listener)_ |
| `session:{id}:state`     | TIME_ADVANCED     | _(never emitted)_          | useGameStateSync _(dead listener)_ |
| `session:{id}:interrupt` | INTERRUPT_REQUEST | send_interrupt             | InterruptContext                   |
| `session:{id}:agent`     | INTERRUPT_REQUEST | send_interrupt             | InterruptContext (backup)          |
| `session:{id}:gm`        | (various)         | (future)                   | useGameStateSync _(logs only)_     |

---

## Audit Findings

### CRITICAL - Will Crash at Runtime

#### 1. Rest Stage Schema Mismatch

**Files:** `packages/tools/src/stage/set-stage.ts` → `apps/web/src/components/stage/RestStage.tsx`

The tool emits flat fields; the component expects nested objects:

| Field            | Tool Sends                      | Frontend Expects                    |
| ---------------- | ------------------------------- | ----------------------------------- |
| character name   | `name: "Kael"`                  | `characterName: "Kael"`             |
| HP before        | `hpBefore: 8` (number)          | `hpBefore: { current: 8, max: 20 }` |
| HP after         | `hpAfter: 14` (number)          | `hpAfter: { current: 14, max: 20 }` |
| stress recovered | `stressRecovered: 2` (optional) | `stressRecovered: 2` (required)     |

RestStage line 56 does `member.hpAfter.current - member.hpBefore.current` — calling `.current` on a plain number will return `undefined`, causing NaN in the HP bar.

#### 2. Shop Stage Schema Mismatch

**Files:** `packages/tools/src/stage/set-stage.ts` → `apps/web/src/components/stage/ShopStage.tsx`

| Field           | Tool Sends                | Frontend Expects              |
| --------------- | ------------------------- | ----------------------------- |
| item identifier | `id: "sword-01"`          | `itemId: "sword-01"`          |
| description     | `description?` (optional) | `description` (required)      |
| quantity        | _(missing)_               | `quantity: number` (required) |
| category        | _(missing)_               | `category: string` (required) |

ShopStage uses `item.itemId` as React key — will be `undefined`, causing duplicate key warnings and broken buy callbacks.

#### 3. CHARACTER_UPDATED Payload Mismatch

**Files:** `packages/tools/src/events/emitters.ts` → `apps/web/src/hooks/use-game-state-sync.ts`

Tool emits: `{ characterId, characterName, changes }`
Hook expects: `{ character: CharacterSnapshot }`

The check `event.payload?.character` is always falsy, so **CHARACTER_UPDATED events are silently dropped** — character state never syncs via WebSocket.

### HIGH - Functional Gaps

#### 4. Clock Payload Field Mismatch

**Emitter:** `{ clockId, clockName, stage, stagesRemaining, doom, autoTicked }`
**Consumer (useGameEventFeed):** expects `{ id, name, segments, filled, previousFilled, type }`
**Consumer (useGameStateSync):** expects `{ id, name, segments, filled, type }`

Clock ticks emit with different field names than what either consumer expects.

#### 5. Duplicate Character Channel Subscription

**File:** `apps/web/src/hooks/use-game-state-sync.ts:150,169`

Two separate `subscribe()` calls on `session:{id}:character`:

- Line 150: handles CHARACTER_UPDATED
- Line 169: handles STRESS_CHANGED, TRAUMA_GAINED

Works today (different event type filters) but doubles handler invocations and risks confusion during refactoring.

#### 6. Unsafe `as unknown as CharacterSnapshot` Cast

**File:** `apps/web/src/hooks/use-game-state-sync.ts:193`

TRAUMA_GAINED creates a partial object `{ id, name, traumaAdded, totalTraumas }` and casts to `CharacterSnapshot`. This partial object replaces the full character in state, losing HP, stress, conditions, etc.

#### 7. 11 Event Types Defined But Never Emitted

```
TIME_ADVANCED, SNAPSHOT_UPDATED, DEADLINE_ADDED, DEADLINE_EXPIRED,
DEADLINE_REMOVED, PLAYER_JOINED, PLAYER_LEFT, INVESTIGATION_STARTED,
EVIDENCE_ADDED, HYPOTHESIS_ADDED, CLUE_REVEALED, SCENE_ENTERED
```

These are defined in `packages/tools/src/events/channels.ts` but no tool ever calls an emitter for them. Frontend listeners for TIME_ADVANCED and SNAPSHOT_UPDATED are dead code.

### MEDIUM - Should Fix

#### 8. Auto-Start useEffect Fires Too Often

**File:** `apps/web/src/components/views/SoloSessionContent.tsx:230`

Dependency array has 8 items including `state.characters` (array ref changes on every update). The ref guard `startMessageSentRef` prevents duplicate sends, but the effect body runs unnecessarily on every character update.

#### 9. WebSocket onopen Missing Stale Connection Guard

**File:** `apps/web/src/contexts/EventBusContext.tsx:139`

Per CLAUDE.md WebSocket patterns, `ws.onopen` should check `wsRef.current === ws` before processing. Missing in current code — can cause dev-only bugs in React Strict Mode.

#### 10. `as any` Inventory Casts in SoloView

**File:** `apps/web/src/components/views/SoloView.tsx:241,244,252`

`CharacterSnapshot` doesn't include `inventory`. Three `as any` casts to access it. Should either extend the type or create a proper interface.

### LOW - Code Quality

#### 11. Debug console.log Leftovers

- `use-rpg-agent.ts:37` — logs sessionId/worldId on every mount
- `SoloSessionContent.tsx:159` — logs item action
- `SoloSessionContent.tsx:212-214` — logs auto-start message
- `use-game-state-sync.ts:243` — logs all GM events

#### 12. Unvalidated Interrupt Context Casts

**Files:** PushRollForm.tsx:68, ResistConsequenceForm.tsx:79, PositionEffectForm.tsx:49

All use `interrupt.context as unknown as XContext` with no runtime validation.

---

## Priority Fix Order

| #   | Issue                          | Severity | Effort | Files                                 |
| --- | ------------------------------ | -------- | ------ | ------------------------------------- |
| 1   | Rest stage schema mismatch     | CRITICAL | 30min  | set-stage.ts + RestStage types        |
| 2   | Shop stage schema mismatch     | CRITICAL | 30min  | set-stage.ts + ShopStage types        |
| 3   | CHARACTER_UPDATED payload      | CRITICAL | 20min  | emitters.ts or use-game-state-sync.ts |
| 4   | Clock payload field names      | HIGH     | 20min  | emitters.ts or use-game-event-feed.ts |
| 5   | TRAUMA_GAINED unsafe cast      | HIGH     | 15min  | use-game-state-sync.ts                |
| 6   | Merge duplicate character subs | HIGH     | 10min  | use-game-state-sync.ts                |
| 7   | Auto-start deps cleanup        | MEDIUM   | 10min  | SoloSessionContent.tsx                |
| 8   | WS onopen stale guard          | MEDIUM   | 5min   | EventBusContext.tsx                   |
| 9   | Inventory type safety          | MEDIUM   | 15min  | SoloView.tsx + types                  |
| 10  | Remove dead event listeners    | LOW      | 10min  | use-game-state-sync.ts                |
| 11  | Clean debug logs               | LOW      | 5min   | Multiple                              |
| 12  | Validate interrupt contexts    | LOW      | 20min  | 3 form files                          |
