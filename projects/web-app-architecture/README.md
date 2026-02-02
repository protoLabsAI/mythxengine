# Web App Architecture

Full site architecture for MythxEngine web application including world generation, documentation, blog, multiplayer game sessions, and solo mode.

## Status: Ready for Implementation

Components have been built. Integration work is ready to begin.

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
| Role determination | Single URL, role from session membership |
| Outcome display | Fixed panel (dedicated area, not inline) |
| Migration strategy | Full replace of existing session page |
| Auth system | Payload CMS for now, migrate to Clerk later |
| Design system | GlyphKit/mythx-theme with 5 genre themes |

## Current State

### Already Built

- All 4 contexts (GameState, EventBus, Dialog, Interrupt)
- Base game components (HPBar, CharacterCard, CombatStatus, etc.)
- Role-based views (GMView, PlayerView, SharedView, ViewRouter)
- Stress components (StressBar, StressControl)
- Outcome components (OutcomeBadge, OutcomeDisplay, PositionBadge, EffectBadge)
- GM tools (PositionSelector, EffectSelector, GMMovesSuggestion)
- Interrupt forms (PushRollForm, ResistConsequenceForm, PositionEffectForm)

### Integration Gap

- Session page uses inline layout, not ViewRouter
- Components exist but aren't wired into views
- No outcome panel in any view
- No stress display in character cards
- No GM tools panel in GMView

## Architecture Overview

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

## Implementation Order

### Phase 1: Core Game Integration
1. Session page rewrite (uses ViewRouter)
2. OutcomePanel component
3. GMToolsPanel component
4. Update all three views

### Phase 2: Solo Mode
5. Solo page route
6. SoloView component (simplified PlayerView)
7. AI party display

### Phase 3: Site Pages
8. Play hub
9. Dashboard
10. World library

### Phase 4: Content
11. Docs structure
12. Blog integration (Payload CMS)

## Next Steps (When Ready)

1. Start with `apps/web/src/app/(frontend)/play/[sessionId]/page.tsx` - rewrite to use ViewRouter
2. Create `OutcomePanel.tsx` and `GMToolsPanel.tsx`
3. Update GMView with right sidebar
4. Update PlayerView with right sidebar
5. Test with all 5 genre themes
