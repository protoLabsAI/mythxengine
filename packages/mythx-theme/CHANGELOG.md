# @mythxengine/glyphkit

## 0.1.1

### Patch Changes

- 34bc374: Make `framer-motion` a required peer dependency.

  In 0.1.0 it was marked optional, but the top-level `dist/index.js` chunk imports `motion` transitively (because `Button`, `Card`, `Dialog`, `Frame`, `Tooltip`, `Skeleton`, `Popover`, `DropdownMenu`, and `Drawer` all bundle their own retro animation). Consumers who didn't install `framer-motion` hit `ERR_MODULE_NOT_FOUND` at import time even when they only used theming or icons.

  Reflect reality: framer-motion is required. Install instructions in the README already showed it as a paired install; the peer-dep flag now matches.

  If you only want the theme system and never animation, an upcoming release will split the bundle so the top-level chunk is motion-free.

## 0.1.0

Initial public release of GlyphKit (`@mythxengine/glyphkit`).

Previously the in-repo workspace package `@mythxengine/mythx-theme` — renamed and published as a real component library under the `@mythxengine` npm scope.

**Themes**

- 5 genre presets (`kingdom-quest`, `neon-terminal`, `alpha-complex`, `shadow-realm`, `deep-dungeon`) wired through `ThemeProvider` + `useTheme`
- Runtime CSS-var emission via `generateCSSVariables` / `generateFullStylesheet`; ships both Tailwind-indexed (`--color-primary-500`) and semantic shorthand (`--primary`) tokens
- `warning` and `info` color scales fleshed out across all 5 themes

**Composed primitives** — styling + retro motion in one component

- `Button`, `Card` (+ Header/Title/Description/Content/Footer), `Dialog` (+ Header/Title/Description/Body/Footer/Close), `Frame`, `Tooltip`, `Skeleton` (+ `SkeletonText`), `Popover`, `DropdownMenu`, `Drawer` (+ Header/Title/Body/Footer)

**Form primitives**

- `Badge`, `Input`, `Textarea`, `Label`, `Select`, `Separator`, `ScrollArea`, `PixelCheckbox`, `PixelSlider`, `PixelTabs` / `PixelTabPanel`

**Motion subpath** — `@mythxengine/glyphkit/motion`

- Framer Motion wrappers (`PixelMotion`, `PixelButton`, `PixelCard`, `PixelDialog`, `PixelStatusBar`, `PixelIcon`) with step-based easing
- Hooks: `usePixelAnimation`, `usePixelSpring`, `useReducedMotion`
- Variant presets for buttons / cards / dialogs / status bars / cursors + genre-flavored sets (fantasy / sci-fi / paranoia / horror / dungeon)

**Icons subpath** — `@mythxengine/glyphkit/icons`

- Theme-aware icon registry built on pixelarticons; condition + genre + UI icon catalogs

**Styles subpath** — `@mythxengine/glyphkit/styles`

- Baseline stylesheet (~7.5 kB): pixel utility classes (`border-pixel*`, `shadow-pixel-*`, `font-pixel`), genre effects (`effect-scanlines`, `effect-crt`, `effect-vignette`, `effect-glitch`), `prefers-reduced-motion` defaults, focus-visible styles

Peer deps: `react` 18 or 19; `react-dom` 18 or 19; `framer-motion` 11 or 12 (optional, only required when importing from `/motion`).
