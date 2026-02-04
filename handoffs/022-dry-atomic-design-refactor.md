# Handoff: DRY Atomic Design Refactoring

**Date**: 2026-02-03
**Handoff Number**: 022

---

## Overview/Summary

Consolidated duplicate code across views and established shared style constants following atomic design principles. The main achievements:

1. **Created `lib/styles.ts`** - Centralized style constants eliminating 22 duplicate `pixelSurface` definitions
2. **Created reusable UI atoms** - `ConnectionStatus` and `SidebarHeader` components
3. **Extracted `CharacterDetailPanel`** - Moved inline component from PlayerView to shared game components
4. **Updated all views** - SoloView, GMView, PlayerView, SharedView now use shared components
5. **Added Storybook coverage** - Stories for all new components

## Background/Context

An audit identified significant code duplication across the codebase:
- `pixelSurface` constant was defined in 22 different files
- `ConnectionStatusIndicator` was duplicated 4 times across views
- `SidebarHeader` had 3 variations across views
- Inline `CharacterDetailPanel` in PlayerView should have been shared

This refactoring follows atomic design principles where Storybook serves as the source of truth for component design.

## Current State

What has been completed:
- [x] Created `lib/styles.ts` with shared style constants
- [x] Created `ConnectionStatus` atom component
- [x] Created `SidebarHeader` molecule component
- [x] Extracted `CharacterDetailPanel` from PlayerView
- [x] Updated all 4 views to use shared components
- [x] Replaced `pixelSurface` in all 22 files with imports
- [x] Created Storybook stories for new components
- [x] Updated `NewSoloClient` wizard to use `GameViewport`/`ScreenFrame`/`PixelWindow` layout
- [x] Added `headerAction` prop to `PixelWindow` component
- [x] Added `fillContent` prop to `PixelWindow` for proper flex/scroll layouts
- [x] Fixed wizard step components to not duplicate headers (removed h2, kept descriptions)
- [x] Documented unified menu/wizard layout pattern
- [x] Updated `world/[worldId]/page.tsx` to use `GameMenuLayout` with pixel theme styling
- [x] Updated `world/[worldId]/session/[sessionId]/` to use `GameSessionLayout`
- [x] Created `DashboardStats.stories.tsx` with 9 story variants
- [x] Created `DashboardTabs.stories.tsx` with 9 story variants

Remaining from original plan:
- [ ] Mark deprecated `StatBar` in game/ (canonical is in fantasy/)
- [ ] Evaluate `DiceRollCard` as thin wrapper around `DiceDisplay`
- [ ] Create stories for existing components missing coverage (ConditionList, DiceDisplay, views)

## Technical Approach

### Style Constants Strategy

Two variants provided to handle different Tailwind syntax versions:
```typescript
// Standard Tailwind arbitrary value syntax (most files)
export const pixelSurface = "bg-[var(--surface)] border-2 border-[var(--foreground-muted)]/30";

// Tailwind v4 shorthand syntax (solo-wizard, world-library)
export const pixelSurfaceV4 = "bg-(--surface) border-2 border-(--foreground-muted)/30";
```

Files using v4 syntax import with alias: `import { pixelSurfaceV4 as pixelSurface } from "@/lib/styles";`

### Component Architecture

```
lib/styles.ts          <- Shared style constants
    ↓
ui/connection-status   <- Atom: status indicator
ui/sidebar-header      <- Molecule: composes ConnectionStatus
    ↓
game/CharacterDetailPanel <- Organism: composes HPBar, StressBar, ConditionList
    ↓
views/*View.tsx        <- Views: compose molecules and organisms
```

### Export Pattern

New `ui/index.ts` barrel file created for UI component exports:
```typescript
export { ConnectionStatus, ConnectionStatusInline, type ConnectionStatusProps } from "./connection-status";
export { SidebarHeader, type SidebarHeaderProps } from "./sidebar-header";
```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/lib/styles.ts` | **NEW** - Shared style constants |
| `apps/web/src/components/ui/connection-status.tsx` | **NEW** - Connection status indicator atom |
| `apps/web/src/components/ui/sidebar-header.tsx` | **NEW** - Sidebar header molecule |
| `apps/web/src/components/ui/index.ts` | **NEW** - UI component barrel exports |
| `apps/web/src/components/game/CharacterDetailPanel.tsx` | **NEW** - Extracted from PlayerView |
| `apps/web/src/components/game/index.ts` | Updated with CharacterDetailPanel exports |
| `apps/web/src/components/views/*.tsx` | Updated to use shared components |
| `stories/3-Primitives/ConnectionStatus.stories.tsx` | **NEW** - Storybook stories |
| `stories/3-Primitives/SidebarHeader.stories.tsx` | **NEW** - Storybook stories |
| `stories/4-Game/Display/CharacterDetailPanel.stories.tsx` | **NEW** - Storybook stories |
| `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx` | Updated to use GameViewport layout |
| `apps/web/src/app/(frontend)/world/[worldId]/page.tsx` | Updated to use GameMenuLayout |
| `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx` | Updated to use GameSessionLayout |
| `apps/web/src/components/fantasy/PixelWindow.tsx` | Added `headerAction` and `fillContent` props |
| `apps/web/src/components/solo-wizard/*.tsx` | Removed duplicate headers from step components |
| `stories/9-Features/Dashboard/DashboardStats.stories.tsx` | **NEW** - Dashboard stats stories |
| `stories/9-Features/Dashboard/DashboardTabs.stories.tsx` | **NEW** - Dashboard tabs stories |

## Acceptance Criteria

- [x] `grep -r "const pixelSurface" apps/web/src` returns only `lib/styles.ts`
- [x] All views use shared `SidebarHeader` or `ConnectionStatus` components
- [x] `CharacterDetailPanel` is importable from `@/components/game`
- [x] No type errors in modified files
- [x] Storybook stories exist for all new components

## Post-Audit Fix: Solo Wizard Layout

The solo wizard (`NewSoloClient`) was not included in the original audit because:
- The audit focused on **duplicate code patterns** (pixelSurface, ConnectionStatus, etc.)
- The wizard had a **missing layout pattern** (should use GameViewport), not duplicate code

**Fixes Applied:**
- Wrapped wizard in `GameViewport` + `ScreenFrame` for consistent game layout
- Used `PixelWindow` components for header, content, and footer sections
- Added `headerAction` prop to `PixelWindow` to support back navigation button
- Added `fillContent` prop to `PixelWindow` for proper ScrollArea support
- Removed duplicate headers from wizard step components (PixelWindow title is canonical)

## Unified Menu/Wizard Layout Pattern

Established a consistent layout pattern for all menus and wizards:

### Layout Hierarchy
```
GameViewport (or GameMenuLayout)
  └── ScreenFrame
        └── Container (flex flex-col)
              ├── Header PixelWindow (flex-shrink-0)
              ├── Content PixelWindow (flex-1 min-h-0, fillContent)
              │     └── ScrollArea (h-full -m-4)
              │           └── Content padding (p-4)
              └── Footer PixelWindow (flex-shrink-0)
```

### Key Rules
1. **Single source of truth for titles**: Container (PixelWindow) provides title, not content
2. **Content fills available space**: Use `fillContent` prop on PixelWindow containing ScrollArea
3. **ScrollArea padding compensation**: Use `-m-4` on ScrollArea, `p-4` on inner content
4. **Descriptions, not headers**: Step/page content should use subtle descriptions, not duplicate h2 titles

### Reference Implementations
| Component | Pattern | Location |
|-----------|---------|----------|
| NewSoloClient | Multi-step wizard | `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx` |
| SettingsOverlay | Modal dialog with tabs | `apps/web/src/components/settings/SettingsOverlay.tsx` |
| GameMenuLayout | Hub pages | `apps/web/src/components/layouts/GameMenuLayout.tsx` |

### PixelWindow Props for Layouts
```typescript
<PixelWindow
  title="SECTION TITLE"           // Canonical title location
  variant="simple"
  className="flex-1 min-h-0"      // For flex containers
  fillContent                     // Enables proper ScrollArea support
>
  <ScrollArea className="h-full -m-4">
    <div className="p-4">
      {/* Content with description, not h2 header */}
      <p className="text-xs text-(--foreground-muted) text-center">
        Helpful description text
      </p>
      {/* Rest of content */}
    </div>
  </ScrollArea>
</PixelWindow>
```

## Open Questions/Considerations

1. **v4 Syntax Migration**: Some files use Tailwind v4 shorthand (`bg-(--surface)`) while others use standard syntax (`bg-[var(--surface)]`). Both produce identical CSS but look different. Consider migrating all to one syntax eventually.

2. **StatBar Deprecation**: The plan mentioned marking `StatBar` in game/ as deprecated (canonical is in fantasy/). This wasn't done - evaluate if still needed.

3. **DiceRollCard Evaluation**: Plan noted `DiceRollCard` may be a thin wrapper around `DiceDisplay`. Evaluate if it should be removed or merged.

4. **Pre-existing Type Errors**: The codebase has some unrelated type errors involving `PixelMotion` props and `framer-motion` types. These are not from this refactoring but should be addressed.

## Next Steps

1. **Run Storybook** to verify new stories render correctly:
   ```bash
   pnpm run storybook
   ```

2. **Consider additional stories** for components identified as missing coverage:
   - `ConditionList.stories.tsx`
   - View stories (`SoloView`, `GMView`, `PlayerView`, `SharedView`)

3. **Address StatBar deprecation** if still relevant:
   ```typescript
   /** @deprecated Use StatBar from '@/components/fantasy/StatBar' instead */
   ```

4. **Clean up DiceRollCard** if it's truly just a wrapper

5. **Commit changes** - 19 files modified in this session:
   ```bash
   git add -A
   git commit -m "refactor: DRY atomic design - GameViewport layouts and dashboard stories"
   ```
