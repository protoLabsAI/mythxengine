# @glyphkit/core

## 0.2.0

### Minor Changes

- 3569941: Initial public release of GlyphKit (`@glyphkit/core`).

  Previously `@mythxengine/mythx-theme` — renamed and published as a real component library.

  **Themes**
  - 5 genre presets (`kingdom-quest`, `neon-terminal`, `alpha-complex`, `shadow-realm`, `deep-dungeon`) wired through `ThemeProvider` + `useTheme`
  - Runtime CSS-var emission via `generateCSSVariables` / `generateFullStylesheet`; ships both Tailwind-indexed (`--color-primary-500`) and semantic shorthand (`--primary`) tokens
  - `warning` and `info` color scales fleshed out across all 5 themes

  **Composed primitives** — styling + retro motion in one component
  - `Button`, `Card` (+ Header/Title/Description/Content/Footer), `Dialog` (+ Header/Title/Description/Body/Footer/Close), `Frame`, `Tooltip`, `Skeleton` (+ `SkeletonText`), `Popover`, `DropdownMenu`, `Drawer` (+ Header/Title/Body/Footer)

  **Form primitives**
  - `Badge`, `Input`, `Textarea`, `Label`, `Select`, `Separator`, `ScrollArea`, `PixelCheckbox`, `PixelSlider`, `PixelTabs` / `PixelTabPanel`

  **Motion subpath** — `@glyphkit/core/motion`
  - Framer Motion wrappers (`PixelMotion`, `PixelButton`, `PixelCard`, `PixelDialog`, `PixelStatusBar`, `PixelIcon`) with step-based easing
  - Hooks: `usePixelAnimation`, `usePixelSpring`, `useReducedMotion`
  - Variant presets for buttons / cards / dialogs / status bars / cursors + genre-flavored sets (fantasy / sci-fi / paranoia / horror / dungeon)

  **Icons subpath** — `@glyphkit/core/icons`
  - Theme-aware icon registry built on pixelarticons; condition + genre + UI icon catalogs

  **Styles subpath** — `@glyphkit/core/styles`
  - Baseline stylesheet (~7.5 kB): pixel utility classes (`border-pixel*`, `shadow-pixel-*`, `font-pixel`), genre effects (`effect-scanlines`, `effect-crt`, `effect-vignette`, `effect-glitch`), `prefers-reduced-motion` defaults, focus-visible styles

  Peer deps: `react` 18 or 19; `react-dom` 18 or 19; `framer-motion` 11 or 12 (optional, only required when importing from `/motion`).
