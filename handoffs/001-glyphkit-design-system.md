# Handoff: GlyphKit 16-Bit Design System

**Date**: 2026-02-02
**Handoff Number**: 001

---

## Overview/Summary

Implemented a complete whitelabel theming pipeline for MythxEngine TTRPG applications with a 16-bit pixel-art aesthetic. The system supports 5 genre-specific themes (fantasy, sci-fi, paranoia, horror, dungeon crawl) with dark-mode-first design, CSS variable generation, and Storybook integration for component development.

This work establishes the visual foundation for the entire MythxEngine platform, enabling different TTRPG games to have appropriate genre theming while sharing a consistent design language.

## Background/Context

### Decisions Made

| Decision            | Choice                      | Rationale                                       |
| ------------------- | --------------------------- | ----------------------------------------------- |
| Color Scheme        | Dark mode forced by default | POC focus - light mode exists but is hidden     |
| System Preference   | Ignored                     | Do not respect `prefers-color-scheme`           |
| Animation Style     | `steps()` timing            | Authentic retro pixel feel                      |
| Grid Alignment      | 8px base unit               | Pixel-perfect spacing                           |
| Font Rendering      | No anti-aliasing            | Crisp pixel fonts                               |
| Storybook Framework | `@storybook/react-vite`     | Next.js 15.5.x incompatibility with nextjs-vite |

### Technical Constraints

- Tailwind CSS v4 with `@tailwindcss/postcss` plugin
- React 19 compatibility required
- Monorepo structure with pnpm workspace
- ESM-only package builds

## Current State

### Completed

- [x] `@mythxengine/mythx-theme` package created with full API
- [x] 5 genre theme presets (kingdom-quest, neon-terminal, alpha-complex, shadow-realm, deep-dungeon)
- [x] ThemeProvider React context with persistence
- [x] CSS variable generation system
- [x] Pixel transition animations (scanline, flash, wipe, pixelate, glitch)
- [x] ThemeSelector and ThemeToggle components
- [x] Storybook configured and working at localhost:6006
- [x] Stories for themes, components, and genre-specific UI
- [x] Removed torch-flicker effect (accessibility hazard - strobing)
- [x] Package README documentation
- [x] Developer documentation in `docs/dev/`

### Storybook Stories Created

- Theme/ThemeShowcase - All 5 themes comparison
- Theme/ColorPalette - Color scale visualization
- Theme/GenreEffects - Scanlines, CRT, vignette demos
- Components/Button - Button variants
- Fantasy/PixelWindow, Fantasy/StatBar
- SciFi/TerminalWindow, SciFi/HologramPanel
- Paranoia/ClearancePanel, Paranoia/FriendComputer

## Technical Approach

### Package Architecture

```
packages/mythx-theme/
├── src/
│   ├── config/           # Zod schemas, types, tokens
│   ├── generator/        # CSS variable generation
│   ├── provider/         # React ThemeProvider
│   ├── registry/         # Theme storage + 5 presets
│   ├── transitions/      # Retro animations
│   └── components/       # ThemeSelector, ThemeToggle
```

### Key Patterns

1. **Zod schemas** - All config validated with Zod, types inferred
2. **CSS variables** - All colors/tokens as CSS custom properties
3. **Data attributes** - `data-theme`, `data-color-scheme`, `data-genre` on `:root`
4. **Effect classes** - `.effect-scanlines`, `.effect-crt`, etc.
5. **Steps timing** - All animations use `steps(N, end)` for retro feel

### Storybook Configuration

- Uses `@storybook/react-vite` (NOT nextjs-vite due to Next 15.5 incompatibility)
- Theme decorator wraps all stories with ThemeProvider
- Theme toolbar selector for switching genres
- PostCSS configured for Tailwind v4

## Key Files and Documentation

| File                                                  | Purpose                      |
| ----------------------------------------------------- | ---------------------------- |
| `packages/mythx-theme/README.md`                      | Package API documentation    |
| `packages/mythx-theme/src/config/theme-config.ts`     | Core PixelThemeConfig schema |
| `packages/mythx-theme/src/provider/ThemeProvider.tsx` | React context provider       |
| `packages/mythx-theme/src/registry/presets/`          | 5 genre theme presets        |
| `.storybook/main.ts`                                  | Storybook Vite configuration |
| `.storybook/preview.tsx`                              | Theme toolbar and decorators |
| `stories/storybook.css`                               | Global styles for Storybook  |
| `postcss.config.mjs`                                  | Tailwind v4 PostCSS plugin   |
| `docs/dev/design-system.md`                           | Architecture and API guide   |
| `docs/dev/theme-tokens.md`                            | CSS variable reference       |
| `docs/dev/storybook-guide.md`                         | Storybook development guide  |

## Acceptance Criteria

For this phase to be considered complete:

- [x] All 5 genre themes render correctly
- [x] Theme switching works without page reload
- [x] CSS variables applied to document root
- [x] Storybook runs without errors
- [x] No strobing/accessibility-hazardous effects
- [x] Documentation complete for developers
- [ ] Integration with main web app (future phase)
- [ ] Genre-specific component library expansion (future phase)

## Open Questions/Considerations

### For Future Development

1. **Light mode** - Currently hidden. Should it be exposed in UI?
2. **Custom themes** - API supports it, but no UI for user-created themes
3. **Font self-hosting** - Currently using Google Fonts; consider bundling for offline
4. **View Transitions API** - Theme transitions could use native browser API
5. **More genre components** - Each genre needs unique UI elements

### Potential Issues

- **Font loading** - Pixel fonts may flash on slow connections
- **Safari** - Test `steps()` animation performance
- **SSR hydration** - Theme loads from localStorage after hydration; brief flash possible

## Next Steps

Recommended actions for the next developer:

1. **Test in target applications** - Integrate ThemeProvider into `apps/web`
2. **Expand component library** - Add more genre-specific components based on game needs
3. **Add more stories** - Each new component should have Storybook coverage
4. **Consider theming inputs/forms** - Ensure form elements follow pixel aesthetic
5. **Performance audit** - Profile CSS variable updates on theme switch

## Commands Reference

```bash
# Build the theme package
pnpm --filter @mythxengine/mythx-theme build

# Run Storybook
pnpm storybook

# Type check
pnpm --filter @mythxengine/mythx-theme typecheck
```

## Related Resources

- Plan file: `~/.claude/plans/glistening-wibbling-goblet.md`
- Tailwind v4 docs: https://tailwindcss.com/docs
- Storybook docs: https://storybook.js.org/docs
