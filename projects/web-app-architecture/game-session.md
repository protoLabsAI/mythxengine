# Game Session Architecture

Session page architecture, role-based views, and component integration.

## Overview

The game session page (`/play/[sessionId]`) is the core multiplayer experience. It uses a ViewRouter to render different UIs based on the user's role (GM, Player, or Shared screen).

---

## Session Page Flow

```
/play/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Load session, determine role
│  (Server)       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  SessionClient  │  GameSessionProvider wrapper
│  (Client)       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   ViewRouter    │  Route by role
│                 │
└────────┬────────┘
         │
┌────────┼────────┐
▼        ▼        ▼
GMView  PlayerView  SharedView
```

---

## Role Determination

Role is determined from session membership (single URL, role from who you are):

```typescript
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

## Files to Modify

| File | Change |
|------|--------|
| `apps/web/src/app/(frontend)/play/[sessionId]/page.tsx` | Full rewrite to use ViewRouter |
| `apps/web/src/components/views/GMView.tsx` | Add right sidebar with outcome + GM tools |
| `apps/web/src/components/views/PlayerView.tsx` | Add right sidebar with outcome panel |
| `apps/web/src/components/views/SharedView.tsx` | Minimal shell only |
| `apps/web/src/components/game/CharacterCard.tsx` | Add optional stress display |
| `apps/web/src/components/game/index.ts` | Export new panel components |

## Files to Create

| File | Purpose |
|------|---------|
| `apps/web/src/components/game/OutcomePanel.tsx` | Fixed panel for roll outcomes |
| `apps/web/src/components/game/GMToolsPanel.tsx` | GM controls (position/effect, quick actions) |

---

## Verification

1. **Build:** `pnpm --filter web build`
2. **Lint:** `pnpm --filter web lint`
3. **Type check:** `pnpm tsgo --noEmit`
4. **Manual test:**
   - Load session page
   - Verify ViewRouter renders correct view based on role
   - Trigger a roll, verify OutcomePanel updates
   - GM: verify GM Tools panel appears
   - Player: verify own stress visible, party stress hidden
   - Shared: verify no stress, outcomes animated
