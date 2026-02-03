# Handoff: Retro Game UX - Layout System

**Date**: 2026-02-03
**Handoff Number**: 019

---

## Overview/Summary

Transformed the entire app to feel like navigating an old 16-bit game. Created foundation layout components (`GameSessionLayout`, `GameMenuLayout`, `SplitLayout` with secondaryDrawer) and updated all major pages to use the retro aesthetic with `GameViewport` constraints, `ScreenFrame` effects, and pixel-styled scrollbars.

The app now has a consistent retro game feel - no modern web UI patterns. Every screen uses PixelWindow panels, 8px grid spacing, and retro fonts.

## Background/Context

- **Design Philosophy**: Everything is a game screen - Dashboard is "save files", Play hub is "multiplayer lobby", Worlds is "world map"
- **Layout Hierarchy**: `GameViewport → ScreenFrame → SplitLayout/content`
- **No Modern Patterns**: Replaced max-w-6xl containers, standard web headers with pixel-styled game menus

## Current State

### Completed

- [x] **Phase 1: Foundation Components**
  - `GameSessionLayout` - wrapper for active game sessions
  - `GameMenuLayout` - wrapper for menu/navigation screens
  - `SplitLayout` with `secondaryDrawer` support
  - All layout exports updated
  - Storybook stories for all layout components

- [x] **Phase 2: Home/Title Screen** (`/`)
  - Full viewport with game menu
  - Cursor-based menu selection

- [x] **Phase 3: Dashboard** (`/dashboard`)
  - Transformed to "Status Screen" with PixelWindow panels
  - Stats, Quick Actions, Recent Adventures, My Worlds sections

- [x] **Phase 4: Play Hub** (`/play`)
  - Transformed to "Multiplayer Lobby"
  - Quick Join, Available Games, Quick Actions

- [x] **Phase 5: Worlds** (`/worlds`)
  - Transformed to "World Map" selection screen
  - Grid of world cards with filters

- [x] **Phase 6: Generate** (`/generate`)
  - Transformed to "World Forge" creation screen

- [x] **Phase 8: Game Sessions**
  - Solo session uses `GameSessionLayout` + `SplitLayout`
  - `SoloView` refactored to use `SplitLayout`

- [x] **ScrollArea Component**
  - Enhanced with pixel-styled scrollbars
  - Added to all scrollable lists (dashboard, play, worlds, generate, SoloView, GameLogDrawer)

- [x] **Frame Variants Toned Down**
  - Reduced ornate border from 8px to 2px
  - Reduced glow intensity significantly

### Remaining

- [ ] **Phase 7: Solo Wizard** (`/solo/new`)
  - Character creation redesign with class selection cards
  - Step-based wizard with retro styling

- [ ] **GameMenuNav Component**
  - Cursor-based navigation with arrow key support
  - Selection indicator animation
  - Sound effects support (future)

- [ ] **View Refactors**
  - `GMView.tsx` - Use SplitLayout
  - `PlayerView.tsx` - Use SplitLayout
  - `SharedView.tsx` - Use SplitLayout

- [ ] **World Detail Page** (`/world/[worldId]`)
  - Transform to World Info screen

- [ ] **Multiplayer Session Pages**
  - `/world/.../session/...` routes
  - Wrap with GameSessionLayout

- [ ] **Keyboard Navigation**
  - Arrow key navigation throughout
  - Enter to select, Escape to back

- [ ] **Settings Menu System** (NEW - see next section)
  - Retro game-style settings overlay
  - In-game pause menu

## Technical Approach

### Layout Components

```
apps/web/src/components/layouts/
├── GameViewport.tsx      # Constrains to max size, adds frame
├── ScreenFrame.tsx       # Effects (scanlines, vignette, crt)
├── GameSessionLayout.tsx # Combines viewport + frame for gameplay
├── GameMenuLayout.tsx    # Combines viewport + frame for menus
├── SplitLayout.tsx       # Status rail + main + command bar + drawers
└── index.ts              # Exports
```

### Usage Pattern

```tsx
// For game sessions
<GameSessionLayout preset="standard" screenEffect="scanlines" frameVariant="simple">
  <SplitLayout
    statusRail={<StatusContent />}
    mainContent={<MainStage />}
    commandBar={<CommandBar />}
    drawer={<GameLog />}
  />
</GameSessionLayout>

// For menu screens
<GameMenuLayout preset="standard" frameVariant="simple" screenEffect="vignette">
  <div className="h-full flex flex-col">
    <header>...</header>
    <ScrollArea variant="pixel" className="flex-1">
      <PixelWindow title="CONTENT">...</PixelWindow>
    </ScrollArea>
  </div>
</GameMenuLayout>
```

### CSS Variables Used

- `--background`, `--surface`, `--foreground`, `--foreground-muted`
- `--primary`, `--accent`, `--success`, `--warning`
- `--spacing-1` (8px), `--spacing-2` (16px), `--spacing-3` (24px)

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/components/layouts/GameSessionLayout.tsx` | Active game session wrapper |
| `apps/web/src/components/layouts/GameMenuLayout.tsx` | Menu screen wrapper |
| `apps/web/src/components/layouts/SplitLayout.tsx` | Standard game layout with status rail |
| `apps/web/src/components/layouts/GameViewport.tsx` | Viewport constraints + frame |
| `apps/web/src/components/ui/scroll-area.tsx` | Pixel-styled scrollbar |
| `stories/6-Layouts/Overview.mdx` | Layout documentation |
| `stories/6-Layouts/*.stories.tsx` | Layout component stories |

## Acceptance Criteria

For remaining work:

- [ ] Solo Wizard uses retro character creation UI
- [ ] GMView, PlayerView, SharedView use SplitLayout
- [ ] Keyboard navigation works (arrow keys, enter, escape)
- [ ] World detail page uses GameMenuLayout
- [ ] Multiplayer sessions use GameSessionLayout
- [ ] TypeScript passes: `pnpm tsc -p apps/web/tsconfig.json --noEmit`
- [ ] All new components have Storybook stories

## Open Questions/Considerations

1. **Sound Effects**: Plan mentions sound effects for menu navigation - needs audio system
2. **Sprite/Icon System**: Currently using Icon component, may want pixel art sprites
3. **PixelMotion Type Errors**: Pre-existing errors in mythx-theme package with `type` prop
4. **Build Errors**: Pre-existing missing API routes (copilotkit, generate/run)

## Next Steps

### Immediate (Solo Wizard)
1. Review `/solo/new` page structure
2. Create class selection card component
3. Add step-based wizard with retro styling
4. Wire up existing wizard logic with new UI

### Settings Menu System (New Feature)
Planning needed for:
- Retro game-style settings overlay (like screenshot reference)
- PixelSlider component for volume controls
- PixelCheckbox component for toggles
- PixelSelect/dropdown component
- In-game pause menu overlay
- Settings persistence (localStorage or API)

### GameMenuNav Component
1. Create cursor-based menu option component
2. Add keyboard navigation (up/down arrows)
3. Add selection animation
4. Export from game-menu index
