---
"@mythxengine/glyphkit": minor
---

G0 infrastructure: motion-free core, icon tree-shaking fix, test infra, docs.

**Motion-free core.** The top-level `@mythxengine/glyphkit` entry no longer imports framer-motion anywhere in its module graph (JS _and_ `.d.ts`) — `framer-motion` is back to an optional peer, as 0.1.0 intended and the 0.1.1 changelog promised. Motion-capable components (`Button`, `Card`, `Dialog`, `Drawer`, `Icon`, `PixelToast`) render static DOM by default and read an injected motion runtime from context: mount `GlyphMotionProvider` (new, from `@mythxengine/glyphkit/motion`) once near the app root and the same components animate with their retro presets — no prop changes. The `motion` prop and animation passthrough props remain accepted everywhere and degrade gracefully (stripped before the DOM) when no runtime is mounted. A dist-graph test enforces the invariant at build time.

**Icon registration vs tree-shaking.** Built-in icon catalogs (UI/condition/genre) no longer register via module side effects (which `"sideEffects": false` allowed bundlers to drop, breaking `<Icon>` lookups). The registry now lazily registers the defaults on first read; custom `registerIcon`/`registerIcons` entries always win over defaults regardless of ordering. New `registerDefaultIcons()` for explicit eager registration.

**Test infrastructure.** The package now has a `test` script (vitest, wired into turbo with a build-before-test override): cn utility, css-generator output sanity, theme registry (8 presets), icon registry lazy-registration semantics, motion-preset drift guards, SSR/static-render API-compat tests, and the motion-free dist-graph test.

**Docs.** README: preset table updated 5 → 8 (deadband-grim, cassette-retro, cassette-phosphor), motion-free consumer story, icons lazy-registration notes, and an "adding a component" recipe.

Minor API additions (no breaking changes): `GlyphMotionProvider` / `glyphMotionRuntime` on `/motion`; `MotionRuntimeProvider`, `useMotionRuntime`, `stripMotionProps`, `GlyphMotionRuntime` + passthrough types, `BUTTON_MOTION_PRESETS` / `CARD_MOTION_PRESETS` / `DIALOG_MOTION_PRESETS` / `ICON_ANIMATION_PRESETS` on the top level; `registerDefaultIcons` on `/icons`. `ButtonProps`/`CardProps` now type animation passthrough props structurally instead of via framer-motion's `HTMLMotionProps`, so they typecheck without framer-motion installed.
