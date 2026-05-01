# Handoff: GlyphKit Framer Motion Integration

**Date**: 2026-02-02
**Handoff Number**: 010

---

## Overview/Summary

Added Framer Motion animation support to `@mythxengine/mythx-theme` as an optional `/motion` submodule. The implementation provides pixel-perfect, retro 16-bit style animations using step-based easing functions that match CSS `steps(N, end)` timing. All animations respect accessibility preferences via `prefers-reduced-motion`.

This work enables rich, theme-appropriate animations for RPG UI components while maintaining the pixel-art aesthetic of the GlyphKit design system.

## Background/Context

- **Design Decision**: Composition over replacement - the motion module wraps existing patterns rather than replacing them
- **Tree-shakeable**: Framer Motion is an optional peer dependency, keeping bundle size small for projects that don't need animations
- **Pixel-Perfect**: All position values snap to integers to prevent subpixel antialiasing blur
- **Accessibility-First**: All components automatically respect `prefers-reduced-motion` system preference

## Current State

What has been completed:

- [x] Core infrastructure (pixel-easing, pixel-utils, PixelMotion component)
- [x] Hooks (usePixelAnimation, usePixelSpring, useReducedMotion)
- [x] Animation variant library (button, card, dialog, status-bar, cursor)
- [x] Genre-specific variants (fantasy, sci-fi, paranoia, horror, dungeon)
- [x] Component wrappers (PixelButton, PixelCard, PixelDialog, PixelStatusBar, PixelIcon)
- [x] Package.json updated with framer-motion peer dependency and ./motion export
- [x] tsup.config.ts updated for dual entry points
- [x] Storybook stories for all components
- [x] Build passing with type definitions

Remaining work:

- [ ] User testing in actual application
- [ ] Performance profiling with many animated elements
- [ ] Consider adding motion presets for specific game scenarios

## Technical Approach

### Step-Based Easing

```typescript
export const pixelEasing = {
  retro2: pixelSteps(2), // NES-style, very choppy
  retro4: pixelSteps(4), // SNES-style, classic
  retro8: pixelSteps(8), // Smoother but still pixelated
  instant: pixelSteps(1), // Single frame snap
};
```

### Duration Presets

```typescript
export const pixelDurations = {
  instant: 0,
  fast: 0.1, // 100ms - button press
  normal: 0.2, // 200ms - standard transition
  slow: 0.4, // 400ms - bar fill
  verySlow: 0.8, // 800ms - dramatic effect
};
```

### Type Workaround

Framer Motion's types are extremely complex, causing "union type too complex" errors. The PixelMotion component uses a type assertion (`as any`) for the props object to bypass this while maintaining our own clean interface types. This is a pragmatic solution that doesn't affect runtime behavior.

## Key Files and Documentation

| File                                                   | Purpose                                             |
| ------------------------------------------------------ | --------------------------------------------------- |
| `stories/Docs/GettingStarted.mdx`                      | Developer quick-start guide for Storybook           |
| `stories/Introduction.mdx`                             | Theme system overview (updated with motion section) |
| `stories/Motion/Overview.mdx`                          | Motion module API documentation                     |
| `packages/mythx-theme/src/motion/index.ts`             | Public exports for the motion submodule             |
| `packages/mythx-theme/src/motion/core/pixel-easing.ts` | Step-based easing functions                         |
| `packages/mythx-theme/src/motion/core/pixel-utils.ts`  | Pixel snapping utilities                            |
| `packages/mythx-theme/src/motion/core/PixelMotion.tsx` | Core animation wrapper component                    |
| `packages/mythx-theme/src/motion/hooks/`               | Animation control hooks                             |
| `packages/mythx-theme/src/motion/variants/`            | Animation presets by component type                 |
| `packages/mythx-theme/src/motion/variants/genre/`      | Theme-specific animation presets                    |
| `packages/mythx-theme/src/motion/components/`          | Pre-built animated components                       |
| `stories/Motion/`                                      | Storybook documentation and demos                   |
| `projects/glyphkit-motion/README.md`                   | Implementation checklist and overview               |

## Acceptance Criteria

- [x] `pnpm --filter @mythxengine/mythx-theme build` succeeds
- [x] Motion module exports work: `import { PixelButton } from '@mythxengine/mythx-theme/motion'`
- [x] Type definitions generated for all exports
- [x] Framer-motion is an optional peer dependency
- [x] Storybook build succeeds (`pnpm build-storybook`)
- [ ] Animations visible in all 5 genre themes (verify with `pnpm storybook`)
- [ ] Reduced motion preference skips animations gracefully

## Open Questions/Considerations

1. **Bundle Size**: The motion module adds ~53KB to the build. Consider lazy loading if this becomes an issue.

2. **Framer Motion Version**: Pinned to ^11.0.0. May need updates as new versions release.

3. **Custom Variants**: The variant presets are extensive but applications may need custom animations. Document how to create custom variants using the primitives.

4. **Performance**: Many simultaneous animations could impact performance. Consider:
   - AnimatePresence for mount/unmount
   - Layout animations carefully (can be expensive)
   - Stagger children for lists

5. **Server Components**: The motion components require 'use client' in Next.js App Router. This is handled by framer-motion itself but worth noting.

6. **Storybook 10 Imports**: MDX files must import from `@storybook/addon-docs/blocks` (not `@storybook/blocks`). Manager config uses `storybook/manager-api` and `storybook/theming/create` (without the `@` prefix).

## Next Steps

1. **Test in Storybook**:

   ```bash
   pnpm storybook
   # Opens at http://localhost:6006
   # Navigate to Motion category in sidebar
   # See Docs/Getting Started for full guide
   ```

2. **Integrate into Application**:

   ```tsx
   // In a client component
   import { PixelButton, PixelCard } from "@mythxengine/mythx-theme/motion";
   ```

3. **Add to Existing Components**: Wrap existing UI elements with motion wrappers for gradual enhancement.

4. **Create Application-Specific Variants**: Use the genre variants as starting points, customize as needed:

   ```typescript
   import { fantasyVariantPresets } from "@mythxengine/mythx-theme/motion";
   // Extend or modify for your specific use case
   ```

5. **Document Usage Patterns**: As patterns emerge in actual usage, add them to the Overview.mdx story.

## Quick Reference

### Basic Usage

```tsx
import { PixelButton, PixelMotion } from '@mythxengine/mythx-theme/motion';

// Pre-built component
<PixelButton variant="pixel">Press Start</PixelButton>

// Custom animation
<PixelMotion
  as="div"
  steps={4}
  duration="fast"
  whileHover={{ y: -2 }}
  whileTap={{ y: 2 }}
>
  Animated Element
</PixelMotion>
```

### Imperative Animation

```tsx
import { usePixelAnimation } from "@mythxengine/mythx-theme/motion";

const controls = usePixelAnimation({ steps: 4 });
await controls.animatePixel({ y: -16, opacity: 1 });
```

### Accessibility Check

```tsx
import { useReducedMotion } from "@mythxengine/mythx-theme/motion";

const shouldReduceMotion = useReducedMotion();
// Animations automatically skipped, but use this for custom logic
```
