# Web App Architecture

Full site architecture for MythxEngine web application including world generation, documentation, blog, multiplayer game sessions, and solo mode.

## Status: Ready for Implementation (Phase 1)

Components have been built. Integration work is ready to begin.

**Last Audit:** 2026-02-02

## Quick Links

| Document | Description |
|----------|-------------|
| [Site IA](./site-ia.md) | Routes, page designs, and navigation structure |
| [Game Session](./game-session.md) | Session page architecture, views, and component integration |
| [AI Control Modes](./ai-control-modes.md) | Manual/Assist/Auto modes for human-AI collaboration |
| [Solo Mode](./solo-mode.md) | Single-player experience with AI GM and party |
| [GlyphKit Theming](./glyphkit-theming.md) | Design system requirements and patterns |
| [Reference Files](./reference-files.md) | Key files to consult during implementation |

## Key Decisions

| Decision | Choice |
|----------|--------|
| Stress visibility | Completely private (only you + GM see yours) |
| Position/Effect defaults | Risky/Standard, GM overrides when needed |
| Role determination | Single URL, role from session membership (auth later) |
| Outcome display | Fixed panel (dedicated area, not inline) |
| Migration strategy | Rewrite session page to use ViewRouter |
| Auth system | Payload CMS for now, migrate to Clerk later |
| Design system | GlyphKit/mythx-theme with 5 genre themes |
| Current route | Keep `/world/[worldId]/session/[sessionId]` for now |

## Current State (Audited 2026-02-02)

### Already Built

**Contexts** (`apps/web/src/contexts/`):
- `GameStateContext` - characters, combat, time, clocks state
- `EventBusContext` - WebSocket pub/sub with Channels helper
- `DialogContext` - modal queue management
- `InterruptContext` - agent interrupt requests

**Game Components** (`apps/web/src/components/game/`):
- CharacterCard, CharacterCardList (with variants: default, compact, mini)
- HPBar, HPBarSimple
- StressBar, StressBarCompact, StressControl (interactive)
- OutcomeBadge, PositionBadge, EffectBadge, PositionEffectBadge
- OutcomeDisplay, OutcomeDisplayInline (with TestOutcome type)
- PositionSelector, EffectSelector, PositionEffectSelector
- GMMovesSuggestion, GMMoveBadge, GMGuidancePanel
- CombatStatus, CombatStatusCompact
- ClockDisplay, ClockList
- TimeTracker, TimeTrackerInline
- DiceDisplay, DiceRollInline
- ConditionBadge, ConditionList

**Views** (`apps/web/src/components/views/`):
- GMView - 2-column (left sidebar + chat)
- PlayerView - 2-column (left sidebar + chat)
- SharedView - 2-column (left sidebar + narrative)
- ViewRouter - routes by role (gm/player/shared)

**Interrupt Forms** (`apps/web/src/components/interrupts/forms/`):
- PushRollForm, ResistConsequenceForm, PositionEffectForm
- RollTestForm, CombatActionForm, PlayerActionForm
- SelectionForm, ConfirmationForm, FreeTextForm

### Integration Gap

| Gap | Details |
|-----|---------|
| **Session page doesn't use ViewRouter** | Uses inline `GameInterface` with custom CharactersPanel, CombatTracker |
| **Views are 2-column, need 3-column** | Missing right sidebar for OutcomePanel + GMToolsPanel |
| **OutcomePanel doesn't exist** | Need to create - subscribes to dice events, shows recent outcomes |
| **GMToolsPanel doesn't exist** | Need to create - Position/Effect, quick actions, GM moves |
| **CharacterCard lacks stress** | StressBar component exists but not wired into CharacterCard |
| **CharacterSnapshot lacks stress** | Type at `packages/types/src/snapshots.ts` missing stress field |
| **No dice event channel** | Need to add `Channels.dice()` and `EventTypes.TEST_RESOLVED` |

### Type Issues Found

`packages/types/src/snapshots.ts` - CharacterSnapshot missing:
```typescript
// Current (line 23-30):
{ id, name, hp, maxHp, conditions, isPlayer }

// Needed:
stress?: { current: number; max: number }
```

`apps/web/src/server/eventBus/types.ts` - Missing:
```typescript
// Channels (add after line 156):
dice: (sessionId: string) => `session:${sessionId}:dice`

// EventTypes (add):
DICE_ROLLED: 'DICE_ROLLED',
TEST_RESOLVED: 'TEST_RESOLVED',
```

## Architecture Overview

### Current Route (existing)
```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Inline GameInterface layout
│  (Client)       │  NOT using ViewRouter
└─────────────────┘
```

### Target Architecture (Phase 1)
```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Load session, use ViewRouter
│  (Client)       │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│   ViewRouter    │  Route by role (hardcoded "gm" initially)
└────────┬────────┘
         │
┌────────┼────────┐
▼        ▼        ▼
GMView  PlayerView  SharedView
(3-col)  (3-col)    (3-col)
```

### Target Layout (3-column)
```
┌──────────────────────────────────────────────────────────────┐
│ Header (if needed)                                            │
├─────────────┬────────────────────────┬───────────────────────┤
│ LEFT (w-72) │ CENTER (flex-1)        │ RIGHT (w-80)          │
│             │                        │                       │
│ Characters  │ Chat/Narrative         │ OutcomePanel          │
│ Combat      │                        │ ─────────────         │
│ Clocks      │                        │ GMToolsPanel (GM)     │
│             │                        │                       │
└─────────────┴────────────────────────┴───────────────────────┘
```

## Implementation Order

### Phase 1: Core Game Integration (Current Focus)
1. Update CharacterSnapshot type (add stress field)
2. Add Channels.dice() and EventTypes.TEST_RESOLVED
3. Create OutcomePanel component
4. Create GMToolsPanel component
5. Update CharacterCard with showStress prop
6. Update GMView with right sidebar
7. Update PlayerView with right sidebar
8. Update SharedView with right sidebar
9. Rewrite session page to use ViewRouter

### Phase 2: AI Control Modes
10. ControlModeSelector component
11. AISuggestionsPanel component
12. Participant settings in session state

### Phase 3: Solo Mode
13. Solo page route (`/solo/[sessionId]`)
14. SoloView component
15. AIPartyMemberCard, SituationPanel, ActionInput

### Phase 4: Site Pages
16. Play hub
17. Dashboard
18. World library

### Phase 5: Content
19. Docs structure
20. Blog integration (Payload CMS)

## Next Steps (Phase 1 Implementation)

1. **Types**: Update `packages/types/src/snapshots.ts` - add optional stress to CharacterSnapshot
2. **Events**: Update `apps/web/src/server/eventBus/types.ts` - add dice channel and events
3. **Create**: `apps/web/src/components/game/OutcomePanel.tsx`
4. **Create**: `apps/web/src/components/game/GMToolsPanel.tsx`
5. **Update**: `apps/web/src/components/game/index.ts` - export new panels
6. **Update**: `apps/web/src/components/game/CharacterCard.tsx` - add showStress prop
7. **Update**: `apps/web/src/components/views/GMView.tsx` - add right sidebar
8. **Update**: `apps/web/src/components/views/PlayerView.tsx` - add right sidebar
9. **Update**: `apps/web/src/components/views/SharedView.tsx` - add right sidebar
10. **Rewrite**: `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx`

## Open Design Questions

### Resolved

| Question | Decision |
|----------|----------|
| Stress visibility | Completely private (only you + GM see yours) |
| Position/Effect timing | Default to risky/standard, GM overrides when needed |
| Role determination | Single URL, role from session membership (auth required) |

### Unresolved (Decide During Implementation)

| Question | Options | Notes |
|----------|---------|-------|
| **Outcome display duration** | Auto-dismiss after 10s / Require acknowledgment / Stay until next roll | Affects UX flow |
| **Shared view animations** | Full outcome cards / Just badges / Minimal | Full cards for streaming? |
| **Sound effects** | None / Criticals only / All outcomes | Consider accessibility |
| **Outcome history** | Show last 5 / Scrollable history / Current only | Memory vs context |

---

## Verification

```bash
# Build
pnpm build

# Type check
pnpm tsgo --noEmit

# Manual test
# 1. Navigate to /world/{worldId}/session/{sessionId}
# 2. Verify 3-column layout
# 3. Verify OutcomePanel in right sidebar
# 4. Verify GMToolsPanel with Position/Effect selector
# 5. Trigger roll, verify OutcomePanel updates
```
