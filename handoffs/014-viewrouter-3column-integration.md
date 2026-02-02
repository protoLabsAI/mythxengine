# Handoff: ViewRouter 3-Column Layout Integration

**Date**: 2026-02-02
**Handoff Number**: 014

---

## Overview/Summary

Completed Phase 1 of the web app architecture plan: integrated the ViewRouter-based 3-column layout into the session page. The session page now uses ViewRouter instead of the inline GameInterface, with all three views (GM, Player, Shared) updated to include a right sidebar containing OutcomePanel and GMToolsPanel.

This work enables the full GM workflow with dice outcome tracking, position/effect framing, and contextual GM guidance - the core UX for running game sessions.

## Background/Context

The session page previously used an inline `GameInterface` component with custom `CharactersPanel`, `CombatTracker`, and `QuickInfoPanel` components. The view components (GMView, PlayerView, SharedView) and ViewRouter existed but weren't being used by the session page.

Key decisions from the architecture plan:
- Stress visibility: completely private (only you + GM see yours)
- Position/Effect defaults: risky/standard, GM overrides when needed
- Outcome display: fixed panel approach (not inline in chat)
- Role: hardcoded to "gm" until auth is implemented

## Current State

What has been completed:
- [x] Added optional `stress` field to CharacterSnapshotSchema
- [x] Added `dice` channel and `DICE_ROLLED`/`TEST_RESOLVED` event types
- [x] Created OutcomePanel component (subscribes to events, filters by mode)
- [x] Created GMToolsPanel component (Position/Effect selector, quick actions, guidance)
- [x] Added `showStress` prop to CharacterCard and CharacterCardList
- [x] Updated GMView to 3-column layout with right sidebar
- [x] Updated PlayerView to 3-column layout with right sidebar
- [x] Updated SharedView to 3-column layout with right sidebar
- [x] Rewrote session page to use ViewRouter
- [x] Created Storybook stories for OutcomePanel and GMToolsPanel
- [x] Updated GMView.stories.tsx for 3-column layout
- [x] Build passes successfully

What remains (Phase 2+):
- [ ] AI Control Modes (Manual/Assist/Auto) - Phase 2
- [ ] Solo Mode (`/solo/[sessionId]`) - Phase 3
- [ ] Route change to `/play/[sessionId]` - Phase 4
- [ ] Role determination from session membership (requires auth)
- [ ] Wire up quick actions in GMToolsPanel to actual functionality
- [ ] Connect OutcomePanel to real dice events (currently uses context but needs event emission)

## Technical Approach

### Layout Structure

**3-Column Layout:**
- Left sidebar (w-72 for GM, w-64 for Player, w-80 for Shared): Characters, combat, clocks
- Center (flex-1): Chat/narrative component (passed via props)
- Right sidebar (w-80): OutcomePanel + GMToolsPanel (GM view) or just OutcomePanel (Player/Shared)

### Stress Visibility Rules
- GM View: Shows stress on all character cards (`showStress={true}`)
- Player View: Shows stress only for own character (in CharacterDetailPanel)
- Shared View: Never shows stress (`showStress={false}`)
- Party members in Player view: No stress shown (private information)

### Component Architecture
- OutcomePanel subscribes to EventBusContext for dice events
- GMToolsPanel maintains Position/Effect state, passes to callbacks
- Both panels are purely presentational - actual event emission needs backend work

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `packages/types/src/snapshots.ts:23-33` | CharacterSnapshotSchema with optional stress |
| `apps/web/src/server/eventBus/types.ts:130-160,162-208` | Channels.dice() and EventTypes |
| `apps/web/src/components/game/OutcomePanel.tsx` | **NEW** - Dice outcome display panel |
| `apps/web/src/components/game/GMToolsPanel.tsx` | **NEW** - GM tools with Position/Effect |
| `apps/web/src/components/game/CharacterCard.tsx` | Updated with showStress prop |
| `apps/web/src/components/views/GMView.tsx` | 3-column layout with right sidebar |
| `apps/web/src/components/views/PlayerView.tsx` | 3-column layout with right sidebar |
| `apps/web/src/components/views/SharedView.tsx` | 3-column layout with right sidebar |
| `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx` | Uses ViewRouter |
| `stories/Game/OutcomePanel.stories.tsx` | **NEW** - Storybook stories |
| `stories/Game/GMToolsPanel.stories.tsx` | **NEW** - Storybook stories |
| `stories/Views/GMView.stories.tsx` | Updated for 3-column layout |
| `projects/web-app-architecture/README.md` | Architecture plan |
| `projects/web-app-architecture/game-session.md` | Session page details |

## Acceptance Criteria

Phase 1 Complete:
- [x] Session page renders 3-column layout via ViewRouter
- [x] GMView shows OutcomePanel + GMToolsPanel in right sidebar
- [x] PlayerView shows OutcomePanel (player mode) in right sidebar
- [x] SharedView shows OutcomePanel (shared mode) in right sidebar
- [x] Character cards show stress when appropriate
- [x] Position/Effect selector is functional in GMToolsPanel
- [x] Build passes (`pnpm build`)
- [x] Storybook stories exist for new components

## Open Questions/Considerations

1. **Event emission**: OutcomePanel currently subscribes to events but nothing emits `TEST_RESOLVED` events yet. Need to wire up the agent's dice rolling to emit these events.

2. **Quick actions**: GMToolsPanel's quick action buttons (Add Stress, Tick Clock, Add Condition, Inflict Harm) just log to console. Need to connect to actual tool execution.

3. **Outcome history**: Currently shows last 5 outcomes in memory. No persistence across page refreshes.

4. **Role hardcoding**: Session page hardcodes `role="gm"`. Need auth system to determine actual role.

5. **GameStateProvider**: Session page wraps with `GameStateProvider` but the actual state loading/syncing may need review to ensure it works with ViewRouter's child views.

## Next Steps

### Immediate (Phase 1 Cleanup)
1. **Commit this work** - All changes are uncommitted
2. **Manual test** - Navigate to `/world/{worldId}/session/{sessionId}` and verify layout
3. **Wire event emission** - When agent resolves a test, emit TEST_RESOLVED event

### Phase 2: AI Control Modes
See `projects/web-app-architecture/ai-control-modes.md`:
1. Create ControlModeSelector component (Manual/Assist/Auto toggle)
2. Create AISuggestionsPanel component (for Assist mode)
3. Add participant settings to session state
4. Wire up mode switching in PlayerView

### Phase 3: Solo Mode
See `projects/web-app-architecture/solo-mode.md`:
1. Create `/solo/[sessionId]` route
2. Create SoloView component (different layout than multiplayer)
3. Create AIPartyMemberCard, SituationPanel, ActionInput components
4. Wire up AI party member decision making

---

## Files Changed (Uncommitted)

```
M  apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx
M  apps/web/src/components/game/CharacterCard.tsx
M  apps/web/src/components/game/index.ts
M  apps/web/src/components/views/GMView.tsx
M  apps/web/src/components/views/PlayerView.tsx
M  apps/web/src/components/views/SharedView.tsx
M  apps/web/src/server/eventBus/types.ts
M  packages/types/src/snapshots.ts
M  stories/Views/GMView.stories.tsx
M  stories/Views/_decorators.tsx
A  apps/web/src/components/game/GMToolsPanel.tsx
A  apps/web/src/components/game/OutcomePanel.tsx
A  stories/Game/GMToolsPanel.stories.tsx
A  stories/Game/OutcomePanel.stories.tsx
```
