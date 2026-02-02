# Frontend UI Patterns for apps/web

Research and patterns from comp exploration to apply to `apps/web` once the design system branch lands.

## Status: Blocked on Design System

The `inciomi` branch contains a design system that will significantly change styling and component foundations. This document captures patterns to apply after that branch merges.

## Quick Links

| Document | Description |
|----------|-------------|
| [State Management](./state-management.md) | Multi-context architecture from rogue-borg |
| [Game Components](./game-components.md) | UI components: HPBar, DiceDisplay, etc. |
| [Interrupt System](./interrupt-system.md) | Player input forms and dialog handling |
| [Reference Files](./reference-files.md) | Key files from comps to reference |

## Source Comps Analyzed

### rogue-borg (`comps/rogue-borg`)
**Best for:** Game UI components, state management, interrupt system

- 50+ interrupt form components
- Multi-context architecture (GameState, EventBus, Dialog, Interrupt)
- Semantic color system (success/warning/error scales)
- Full game UI: HPBar, DiceDisplay, CombatStatus, CharacterSheet

Key paths:
- `src/app/(frontend)/dashboard/context/` - Context providers
- `src/app/(frontend)/dashboard/components/shared/` - Reusable game components
- `src/app/(frontend)/dashboard/config/interruptConfig.tsx` - Interrupt type registry
- `src/app/(frontend)/styles.css` - Color system

### rabbit-hole.io (`comps/rabbit-hole.io`)
**Best for:** Role-based views, GM tools, real-time collaboration

- Role separation: GMView, PlayerView, SharedView
- Floating toolbar pattern for GM controls
- Action queue for GM approval workflow
- Yjs/Hocuspocus for real-time state sync

Key paths:
- `apps/rabbit-hole/app/gm/campaigns/[campaignId]/session/[sessionId]/GMSessionClient.tsx`
- `apps/rabbit-hole/app/gm/worlds/[worldId]/worldbuilder/WorldbuilderClient.tsx`
- `handoffs/2026-01-24_GM_TOOL_PLATFORM_PIVOT.md`

### content-creation (`comps/content-creation`)
**Best for:** LangGraph conversation UI, pacing controls

- ConversationTurn format for chat display
- Tension meter and pacing controls
- Party sidebar with character cards
- Solo game client pattern

Key paths:
- `apps/web/src/app/solo/[sessionId]/solo-game-client.tsx`
- `PRD.md` - Full architecture documentation

## Current apps/web State

**Has:**
- Next.js 15, React 19, Tailwind 4
- CopilotKit + LangGraph agent integration
- WebSocket infrastructure
- Payload CMS for persistence
- Basic game session: chat + character sidebar

**Missing:**
- Rich game components (HPBar, DiceDisplay, etc.)
- Interrupt/dialog system for player input
- Role-based views
- Combat tracker enhancements
- Character sheet detail view

## Architecture Overview

### Target Component Hierarchy

```
<CopilotProvider>
  <GameStateProvider sessionId={sessionId}>
    <EventBusProvider sessionId={sessionId}>
      <DialogProvider>
        <InterruptProvider>
          <GameLayout>
            <GameHeader />
            <GameSidebar>
              <CharactersPanel />
              <CombatTracker />
              <ClocksPanel />
            </GameSidebar>
            <GameMainPanel>
              <ChatInterface />
              <InterruptOverlay />
            </GameMainPanel>
            <FloatingToolbar /> {/* GM only */}
          </GameLayout>
          <DialogStack />
        </InterruptProvider>
      </DialogProvider>
    </EventBusProvider>
  </GameStateProvider>
</CopilotProvider>
```

### Files to Create (Post Design System)

**Contexts:**
- `src/contexts/GameStateContext.tsx`
- `src/contexts/EventBusContext.tsx`
- `src/contexts/DialogContext.tsx`
- `src/contexts/index.ts`

**Game Components:**
- `src/components/game/HPBar.tsx`
- `src/components/game/DiceDisplay.tsx`
- `src/components/game/ConditionBadge.tsx`
- `src/components/game/CharacterCard.tsx`
- `src/components/game/CombatStatus.tsx`
- `src/components/game/TimeTracker.tsx`

**Interrupt System:**
- `src/components/interrupts/InterruptFormWrapper.tsx`
- `src/components/interrupts/InterruptRouter.tsx`
- `src/components/interrupts/forms/*.tsx`

## Key Patterns Summary

### 1. Multi-Context State Management
Separate concerns into focused contexts that compose together:
- GameStateContext: Session data, characters, combat
- EventBusContext: WebSocket, real-time events, interrupts
- DialogContext: Modal/dialog queue with resolver pattern

### 2. Semantic Color System
From rogue-borg's `styles.css`:
```css
--color-success-500: hsl(142 76% 36%);  /* Green: healthy/positive */
--color-warning-500: hsl(38 92% 50%);   /* Yellow: caution */
--color-error-500: hsl(0 84% 60%);      /* Red: danger/critical */
--color-info-500: hsl(199 89% 48%);     /* Cyan: info/PC highlight */
```

### 3. HPBar Color Logic
```typescript
const getColor = (pct: number) =>
  pct > 75 ? 'bg-success-500' : pct > 25 ? 'bg-warning-500' : 'bg-error-500';
```

### 4. Interrupt Flow
1. Agent sends `INTERRUPT_REQUEST` via WebSocket
2. DialogContext displays form via InterruptRouter
3. Form collects player input
4. `onResolve()` sends response back
5. Agent continues with response

### 5. Role-Based Views
- **GMView**: Full control, all combatants, NPC controls
- **PlayerView**: Own character focus, action forms only
- **SharedView**: Narrative display, no controls

## Next Steps (When Design System Ready)

1. Review design system tokens and component primitives
2. Adapt semantic color variables to design system
3. Build game components using design system foundations
4. Implement context providers
5. Wire interrupt system to agent flow
6. Add role-based view switching
