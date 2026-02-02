# Web App Architecture

Full site architecture for MythxEngine web application including world generation, documentation, blog, multiplayer game sessions, and solo mode.

## Status: Phase 2 Complete, Implementing Batch 0 (Icon System)

- **Phase 1 Complete:** ViewRouter integration, 3-column layout, OutcomePanel, GMToolsPanel
- **Phase 2 Complete:** AI Control Modes with CopilotKit frontend tools and agent wiring
- **Batch 0 In Progress:** Pixel icon system (design system completion)

**Last Updated:** 2026-02-02

## Quick Links

| Document | Description |
|----------|-------------|
| [Site IA](./site-ia.md) | Routes, page designs, and navigation structure |
| [Game Session](./game-session.md) | Session page architecture, views, and component integration |
| [AI Control Modes](./ai-control-modes.md) | Manual/Assist/Auto modes for human-AI collaboration |
| [Solo Mode](./solo-mode.md) | Single-player experience with AI GM and party |
| [Icon System](./icon-system.md) | Pixel icon system replacing emoji with proper icons |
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

## Current State (Updated 2026-02-02)

### Phase 1 Complete

**Types Updated:**
- `CharacterSnapshotSchema` - Added optional `stress` field
- `EventTypes` - Added `DICE_ROLLED`, `TEST_RESOLVED`
- `Channels` - Added `dice(sessionId)` channel

**Contexts** (`apps/web/src/contexts/`):
- `GameStateContext` - characters, combat, time, clocks, **participants** (with control modes)
- `EventBusContext` - WebSocket pub/sub with Channels helper
- `DialogContext` - modal queue management
- `InterruptContext` - agent interrupt requests

**Game Components** (`apps/web/src/components/game/`):
- CharacterCard, CharacterCardList (with `showStress` prop)
- HPBar, HPBarSimple
- StressBar, StressBarCompact, StressControl
- OutcomeBadge, PositionBadge, EffectBadge, PositionEffectBadge
- OutcomeDisplay, OutcomeDisplayInline
- PositionSelector, EffectSelector, PositionEffectSelector
- GMMovesSuggestion, GMMoveBadge, GMGuidancePanel
- CombatStatus, CombatStatusCompact
- ClockDisplay, ClockList
- TimeTracker, TimeTrackerInline
- DiceDisplay, DiceRollInline
- ConditionBadge, ConditionList
- **OutcomePanel** - Subscribes to dice events, displays recent outcomes by mode
- **GMToolsPanel** - Position/Effect selector, quick actions, GM guidance

**Views** (`apps/web/src/components/views/`):
- GMView - **3-column** (left sidebar + chat + right sidebar with OutcomePanel/GMToolsPanel)
- PlayerView - **3-column** (left sidebar + chat + right sidebar with OutcomePanel)
- SharedView - **3-column** (left sidebar + narrative + right sidebar with OutcomePanel)
- ViewRouter - routes by role (gm/player/shared)

**Session Page:**
- Rewrote to use ViewRouter instead of inline GameInterface
- Role hardcoded to "gm" (auth required for dynamic roles)

### Phase 2 Complete (AI Control Modes)

**Components Created:**
- `ControlModeSelector` - Manual/Assist/Auto toggle with color-coded buttons
- `ControlModeBadge` - Inline badge showing current mode
- `AISuggestionsPanel` - Displays agent-pushed suggestions

**State Updates:**
- `GameStateContext` - Added `participants: ParticipantSettings[]`
- Added `getParticipant()`, `updateParticipant()`, `setControlMode()` hooks

**CopilotKit Integration:**
- `useAISuggestions` hook - Receives suggestions via `useCopilotAction`
- Agent can call `showSuggestions`, `startGeneratingSuggestions`, `clearSuggestions`
- Views updated to use the hook instead of mock data

**Agent Wiring (Completed):**
- `useParticipantContext` hook exposes control modes to agent
- `assist-mode.md` prompt instructs agent on assist mode behavior
- Views wired to send accepted suggestions back to agent as chat messages
- Agent system prompt includes assist mode instructions automatically

## Architecture Overview

### Current Architecture (Phase 1 Complete)
```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Server Component with Suspense
│  (Server)       │  → Client.tsx (ViewRouter-based)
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

### Original Architecture (before Phase 1)
```
/world/[worldId]/session/[sessionId]
       │
       ▼
┌─────────────────┐
│  Session Page   │  Inline GameInterface layout
│  (Client)       │  NOT using ViewRouter
└─────────────────┘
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

### Phase 1: Core Game Integration ✅ COMPLETE
1. ✅ Update CharacterSnapshot type (add stress field)
2. ✅ Add Channels.dice() and EventTypes.TEST_RESOLVED
3. ✅ Create OutcomePanel component
4. ✅ Create GMToolsPanel component
5. ✅ Update CharacterCard with showStress prop
6. ✅ Update GMView with right sidebar
7. ✅ Update PlayerView with right sidebar
8. ✅ Update SharedView with right sidebar
9. ✅ Rewrite session page to use ViewRouter

### Phase 2: AI Control Modes ✅ COMPLETE
10. ✅ ControlModeSelector component
11. ✅ AISuggestionsPanel component
12. ✅ Participant settings in GameStateContext
13. ✅ CopilotKit frontend tools integration (useAISuggestions hook)
14. ✅ useParticipantContext hook to expose control modes to agent
15. ✅ assist-mode.md prompt for agent behavior
16. ✅ Agent system prompt includes assist mode instructions
17. ✅ Views wired to send accepted suggestions to agent

### Batch 0: Icon System (Design System Completion) 🔄 IN PROGRESS
- Install Pixelarticons package
- Create icon registry with types
- Create Icon component with fallback chain
- Update ConditionBadge to use Icon
- Update ThemeSelector to use Icon
- Add Storybook icon gallery stories

### Phase 3: Solo Mode
- Solo page route (`/solo/[sessionId]`)
- SoloView component
- AIPartyMemberCard, SituationPanel, ActionInput

### Phase 4: Site Pages
- Play hub (`/play`)
- Dashboard (`/dashboard`)
- World library (`/worlds`)

### Phase 5: Content
- Docs structure
- Blog integration (Payload CMS)

## Next Steps (Phase 3: Solo Mode)

**Phase 2 Complete - What's Working:**
- ✅ ControlModeSelector, AISuggestionsPanel components
- ✅ GameStateContext with participants and control modes
- ✅ useAISuggestions hook with CopilotKit frontend tools
- ✅ useParticipantContext hook exposes control modes to agent
- ✅ Agent system prompt includes assist mode instructions
- ✅ Views send accepted suggestions to agent as chat messages

**Phase 3: Solo Mode**
1. Create `/solo/[sessionId]` route
2. Create SoloView component (no role toggle needed)
3. AI GM and AI party members
4. Different layout optimized for single player

**Phase 4: Site Pages**
1. Play Hub (`/`)
2. User Dashboard (`/dashboard`)
3. World Library (`/worlds`)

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
