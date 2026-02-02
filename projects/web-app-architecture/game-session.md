# Game Session Architecture

Session page architecture, role-based views, and component integration.

**Last Updated:** 2026-02-02

## Overview

The game session page is the core multiplayer experience. It will use a ViewRouter to render different UIs based on the user's role (GM, Player, or Shared screen).

---

## Current State vs Target

### Current Session Page
**File:** `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx`

```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  GameSessionPage│  Validates route params
│  (Client)       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  CopilotProvider│  Wraps with AG-UI
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  GameInterface  │  Inline layout (NOT using ViewRouter)
│  - GameHeader   │  - Custom CharactersPanel
│  - CharactersPanel  - Custom CombatTracker
│  - ChatInterface│  - 2-column layout
└─────────────────┘
```

**Issues:**
- Uses inline `GameInterface` component instead of ViewRouter
- ViewRouter exists but is never used
- No role determination - everyone sees same view
- 2-column layout (left sidebar + chat), missing right sidebar

### Target Architecture
```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Validates params, wraps providers
│  (Client)       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   ViewRouter    │  Route by role (gm/player/shared)
└────────┬────────┘
         │
┌────────┼────────┐
▼        ▼        ▼
GMView  PlayerView  SharedView
(3-col)  (3-col)    (3-col)
```

---

## Role Determination

For Phase 1, hardcode `role="gm"` until auth is implemented:

```typescript
// Phase 1: Hardcoded
const role: UserRole = "gm";

// Phase 2+: From session membership
function determineRole(session: Session, userId: string): "gm" | "player" | "shared" {
  if (session.gmId === userId) return "gm";
  if (session.players.some(p => p.userId === userId)) return "player";
  return "shared"; // Observer/spectator mode
}
```

---

## View Layout

All views share a common 3-column layout:

```
┌────────────────────────────────────────────────────────────────────┐
│ Header: Session Name | Time | Connection Status                    │
├──────────────┬─────────────────────────┬───────────────────────────┤
│ LEFT (w-64)  │ CENTER (flex-1)         │ RIGHT (w-80)              │
│              │                         │                           │
│ Characters   │ Chat/Narrative          │ ┌─────────────────────┐   │
│ Combat       │                         │ │ Outcome Panel       │   │
│ Clocks       │                         │ │ (fixed, recent roll)│   │
│              │                         │ └─────────────────────┘   │
│              │                         │                           │
│              │                         │ ┌─────────────────────┐   │
│              │                         │ │ GM Tools (GM only)  │   │
│              │                         │ │ - Position/Effect   │   │
│              │                         │ │ - Quick Actions     │   │
│              │                         │ │ - GM Moves          │   │
│              │                         │ └─────────────────────┘   │
└──────────────┴─────────────────────────┴───────────────────────────┘
```

---

## Session Page Implementation

**File:** `apps/web/src/app/(frontend)/play/[sessionId]/page.tsx`

```typescript
export default function SessionPage({ params }) {
  return (
    <Suspense fallback={<Loading />}>
      <SessionClient sessionId={params.sessionId} />
    </Suspense>
  );
}

"use client";

function SessionClient({ sessionId }) {
  // Load session, determine role
  const { session, snapshot } = useSessionData(sessionId);
  const { userId } = useAuth();
  const role = determineRole(session, userId);

  return (
    <GameSessionProvider sessionId={sessionId} initialSnapshot={snapshot}>
      <ViewRouter
        role={role}
        sessionId={sessionId}
        chatComponent={<ChatInterface />}
      />
    </GameSessionProvider>
  );
}
```

---

## GMView Updates

**File:** `apps/web/src/components/views/GMView.tsx`

Add right sidebar with Outcome Panel and GM Tools:

```typescript
function GMView({ sessionId, chatComponent }) {
  return (
    <div className="flex h-full">
      {/* Left: Characters + Combat */}
      <aside className="w-64 border-r">
        <CharacterPanel role="gm" showStress />
        <CombatPanel />
        <ClockPanel />
      </aside>

      {/* Center: Chat */}
      <main className="flex-1">{chatComponent}</main>

      {/* Right: Outcome + GM Tools */}
      <aside className="w-80 border-l">
        <OutcomePanel mode="gm" />
        <GMToolsPanel />
      </aside>

      <InterruptOverlay />
    </div>
  );
}
```

---

## PlayerView Updates

**File:** `apps/web/src/components/views/PlayerView.tsx`

Add right sidebar with Outcome Panel (filtered to own rolls):

```typescript
function PlayerView({ sessionId, chatComponent, playerId }) {
  return (
    <div className="flex h-full">
      {/* Left: My character + Party (compact) */}
      <aside className="w-64 border-r">
        <MyCharacterPanel showStress />
        <PartyPanel showStress={false} /> {/* Stress is private */}
      </aside>

      {/* Center: Chat */}
      <main className="flex-1">{chatComponent}</main>

      {/* Right: My outcomes only */}
      <aside className="w-80 border-l">
        <OutcomePanel mode="player" playerId={playerId} />
      </aside>

      <InterruptOverlay />
    </div>
  );
}
```

---

## SharedView (Minimal)

**File:** `apps/web/src/components/views/SharedView.tsx`

Keep minimal - user has custom plans for shared screen:

```typescript
function SharedView({ sessionId, chatComponent }) {
  return (
    <div className="flex h-full">
      {/* Basic layout shell */}
      <aside className="w-64 border-r">
        <CharacterPanel role="shared" showStress={false} />
      </aside>

      <main className="flex-1">{chatComponent}</main>

      <aside className="w-80 border-l">
        <OutcomePanel mode="shared" />
      </aside>
    </div>
  );
}
```

---

## OutcomePanel Component

**File:** `apps/web/src/components/game/OutcomePanel.tsx`

Shows most recent roll outcomes with auto-update via EventBus:

```typescript
interface OutcomePanelProps {
  mode: "gm" | "player" | "shared";
  playerId?: string; // For player mode filtering
}

function OutcomePanel({ mode, playerId }) {
  const [outcomes, setOutcomes] = useState<TestOutcome[]>([]);
  const { sessionId } = useGameSession();

  // Subscribe to dice/outcome events
  useEventListener(Channels.dice(sessionId), (event) => {
    if (event.type === EventTypes.TEST_RESOLVED) {
      // Filter based on mode
      if (mode === "gm" ||
          mode === "shared" ||
          (mode === "player" && event.payload.characterId === playerId)) {
        setOutcomes(prev => [event.payload, ...prev].slice(0, 5));
      }
    }
  });

  return (
    <div className="space-y-2 p-4">
      <h3 className="text-sm font-semibold">Recent Outcomes</h3>
      {outcomes.map(outcome => (
        <OutcomeDisplay key={outcome.id} outcome={outcome} variant="compact" />
      ))}
    </div>
  );
}
```

---

## GMToolsPanel Component

**File:** `apps/web/src/components/game/GMToolsPanel.tsx`

GM controls for Position/Effect, quick actions, and move suggestions:

```typescript
function GMToolsPanel() {
  const [positionOverride, setPositionOverride] = useState<Position | null>(null);
  const [effectOverride, setEffectOverride] = useState<EffectLevel | null>(null);
  const { latestOutcome } = useGameState();

  return (
    <div className="p-4 space-y-4">
      {/* Position/Effect Override */}
      <div>
        <h3 className="text-sm font-semibold mb-2">Next Roll Framing</h3>
        <PositionEffectSelector
          position={positionOverride ?? "risky"}
          effect={effectOverride ?? "standard"}
          onPositionChange={setPositionOverride}
          onEffectChange={setEffectOverride}
          variant="compact"
        />
      </div>

      {/* Quick Actions */}
      <div>
        <h3 className="text-sm font-semibold mb-2">Quick Actions</h3>
        <div className="flex gap-2 flex-wrap">
          <PixelButton variant="ghost" size="sm">Add Stress</PixelButton>
          <PixelButton variant="ghost" size="sm">Tick Clock</PixelButton>
          <PixelButton variant="ghost" size="sm">Add Condition</PixelButton>
        </div>
      </div>

      {/* GM Move Suggestions (shows after failure) */}
      {latestOutcome && (latestOutcome.outcome === "failure" || latestOutcome.outcome === "partial") && (
        <GMGuidancePanel
          outcome={latestOutcome.outcome}
          position={latestOutcome.position}
        />
      )}
    </div>
  );
}
```

---

## State & Event Flow

### Outcome Events

```
Agent calls roll_test tool
       │
       ▼
MCP Tool publishes TEST_RESOLVED event
       │
       ▼
EventBus broadcasts to session:${id}:dice channel
       │
       ▼
OutcomePanel receives event via useEventListener
       │
       ▼
OutcomeDisplay renders with animation
```

### Stress Privacy Model

| Viewer | Can See |
|--------|---------|
| GM | All players' stress |
| Player | Own stress only |
| Shared | No stress |

Implementation: CharacterCard receives `showStress` prop based on role.

### Position/Effect Default Behavior

- Default: `position="risky"`, `effect="standard"`
- GM can override via GMToolsPanel before a roll
- Override applies to next roll only, then resets to default

---

## Files to Modify (Phase 1)

| File | Change |
|------|--------|
| `packages/types/src/snapshots.ts` | Add stress field to CharacterSnapshotSchema |
| `apps/web/src/server/eventBus/types.ts` | Add Channels.dice() and TEST_RESOLVED event |
| `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx` | Rewrite to use ViewRouter |
| `apps/web/src/components/views/GMView.tsx` | Add right sidebar with outcome + GM tools |
| `apps/web/src/components/views/PlayerView.tsx` | Add right sidebar with outcome panel |
| `apps/web/src/components/views/SharedView.tsx` | Add right sidebar |
| `apps/web/src/components/game/CharacterCard.tsx` | Add optional stress display |
| `apps/web/src/components/game/index.ts` | Export new panel components |

## Files to Create (Phase 1)

| File | Purpose |
|------|---------|
| `apps/web/src/components/game/OutcomePanel.tsx` | Fixed panel for roll outcomes |
| `apps/web/src/components/game/GMToolsPanel.tsx` | GM controls (position/effect, quick actions) |

---

## Implementation Notes

### Current GMView Structure (line 39-141)
```typescript
// Current: 2-column
<div className="flex h-full">
  <aside className="w-72 ...">  {/* Left sidebar */}
  <main className="flex-1 ..."> {/* Chat */}
  <InterruptOverlay />
</div>

// Target: 3-column
<div className="flex h-full">
  <aside className="w-72 ...">  {/* Left sidebar */}
  <main className="flex-1 ..."> {/* Chat */}
  <aside className="w-80 ...">  {/* NEW: Right sidebar */}
    <OutcomePanel sessionId={sessionId} mode="gm" />
    <GMToolsPanel />
  </aside>
  <InterruptOverlay />
</div>
```

### Current PlayerView Structure (line 117-184)
```typescript
// Current: 2-column
<div className="flex h-full">
  <aside className="w-64 ...">  {/* Left sidebar */}
  <main className="flex-1 ..."> {/* Chat */}
  <InterruptOverlay />
</div>

// Target: 3-column
<div className="flex h-full">
  <aside className="w-64 ...">  {/* Left sidebar */}
  <main className="flex-1 ..."> {/* Chat */}
  <aside className="w-80 ...">  {/* NEW: Right sidebar */}
    <OutcomePanel sessionId={sessionId} mode="player" playerId={characterId} />
  </aside>
  <InterruptOverlay />
</div>
```

---

---

## Interrupt Flows

The interrupt system handles agent ↔ player communication for decisions. Forms already exist in `apps/web/src/components/interrupts/forms/`.

### Push Roll Flow

When the agent detects a partial/failure outcome, it can offer the player a chance to push:

```
Agent detects partial/failure outcome
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_REQUEST │
   │ type: PUSH_ROLL   │
   │ context: {        │
   │   currentOutcome  │
   │   originalRoll    │
   │   currentStress   │
   │   pushCost: 2     │
   │ }                 │
   └──────────────────┘
          │
          ▼
   ┌──────────────────┐
   │ InterruptOverlay  │
   │ renders           │
   │ PushRollForm      │
   └──────────────────┘
          │
    ┌─────┴─────┐
    ▼           ▼
[Accept]    [Push It!]
    │           │
    │           ▼
    │    Roll bonus dice
    │    Apply 2 stress
    │    Calculate new outcome
    │           │
    └─────┬─────┘
          ▼
   ┌──────────────────┐
   │ INTERRUPT_RESPONSE│
   │ {                 │
   │   pushed: bool    │
   │   newOutcome?     │
   │   stressSpent?    │
   │ }                 │
   └──────────────────┘
          │
          ▼
   Agent continues with final outcome
```

**Form:** `apps/web/src/components/interrupts/forms/PushRollForm.tsx`

### GM Position/Effect Flow

Before a roll, the GM can frame the action's risk and potential:

```
Player declares action
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_REQUEST │
   │ type: SET_POS_EFF │
   │ context: {        │
   │   action: string  │
   │   characterName   │
   │   suggested: {    │
   │     position,     │
   │     effect        │
   │   }               │
   │ }                 │
   └──────────────────┘
          │
          ▼
   ┌──────────────────┐
   │ InterruptOverlay  │
   │ renders           │
   │ PositionEffectForm│
   │ (GM VIEW ONLY)    │
   └──────────────────┘
          │
          ▼
   GM selects position + effect
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_RESPONSE│
   │ {                 │
   │   position        │
   │   effect          │
   │ }                 │
   └──────────────────┘
          │
          ▼
   Agent proceeds to roll_test
   with position/effect attached
```

**Form:** `apps/web/src/components/interrupts/forms/PositionEffectForm.tsx`

### Resist Consequence Flow

After taking harm, player can spend stress to reduce severity:

```
Agent applies consequence
          │
          ▼
   ┌──────────────────┐
   │ INTERRUPT_REQUEST │
   │ type: RESIST      │
   │ context: {        │
   │   consequence     │
   │   severity        │
   │   resistCost: 1-3 │
   │   currentStress   │
   │ }                 │
   └──────────────────┘
          │
          ▼
   ┌──────────────────────┐
   │ ResistConsequenceForm │
   └──────────────────────┘
          │
    ┌─────┴─────┐
    ▼           ▼
[Accept]    [Resist!]
    │           │
    │           ▼
    │    Spend stress
    │    Reduce severity
    │           │
    └─────┬─────┘
          ▼
   ┌──────────────────┐
   │ INTERRUPT_RESPONSE│
   │ {                 │
   │   resisted: bool  │
   │   stressSpent?    │
   │   newSeverity?    │
   │ }                 │
   └──────────────────┘
```

**Form:** `apps/web/src/components/interrupts/forms/ResistConsequenceForm.tsx`

---

## Verification

1. **Build:** `pnpm build`
2. **Type check:** `pnpm tsgo --noEmit`
3. **Manual test:**
   - Navigate to `/world/{worldId}/session/{sessionId}`
   - Verify 3-column layout renders
   - Verify OutcomePanel appears in right sidebar
   - Verify GMToolsPanel appears below OutcomePanel (GM view)
   - Trigger a roll via chat, verify OutcomePanel updates
   - Verify character cards show stress when character has stress data
