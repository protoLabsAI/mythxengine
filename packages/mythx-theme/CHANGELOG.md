# @mythxengine/glyphkit

## 0.3.0

### Minor Changes

- addc25d: `PixelDialog` now provides complete modal semantics when it renders its overlay.

  With `showOverlay` (the default) the dialog blocks the page, so its surface carries `role="dialog"` and `aria-modal="true"`, as `Dialog`, `AlertDialog`, and `Drawer` already do. Focus moves into the modal, Tab and Shift+Tab stay inside it, and focus returns to the prior control on close. Screen readers announce the labelled dialog, and app-level shortcuts that must stand down while a modal is open (a global Escape, say) can detect it. Role and modal attributes remain overridable through props, for example `role="alertdialog"` on a confirmation. Surfaces without an overlay, such as `PixelAlert`, keep their existing focus behavior.

  Escape now closes the topmost `PixelDialog` by default. Nested dialogs share the focus-trap stack, so one keypress closes one layer and restores focus to that layer's opener. Set `closeOnEscape={false}` for a modal that must keep ownership of Escape without closing.

  Released as a minor, not a patch: this changes the accessibility tree consumers see. `getByRole("dialog")` now matches `PixelDialog`, and assistive tech now treats the rest of the page as inert while one is open, which can change the results of downstream tests and screen-reader behaviour.

- a71169a: `StakesChips` renders stakes without a position or an effect. In `StakesDisplay`, `position` and `effect` are now optional, and each variant shows only what's present. A world without position and effect frames a roll by its test alone ("STR · hard").

  Released as a minor, not a patch: widening `StakesDisplay` changes a public type. Code that reads `stakes.position` or `stakes.effect` from a `StakesDisplay` now has to handle `undefined`.

## 0.2.1

### Patch Changes

- 096aa8f: Two consumer-facing fixes: RSC imports and dialog centering under motion.

  **`"use client"` preserved in dist (#616).** esbuild strips the directive from module tops during bundling, so Next.js consumers could not import any glyphkit component from a server component — the webpack build failed because dist JS was treated as server code. tsup now re-emits the directive via `banner.js`, which esbuild prepends to every output file (code-split chunks included), so the whole dist graph is marked as a client boundary. The directive is a bare string expression — inert outside RSC bundlers — so node consumers of the generator/icons entries are unaffected. A dist-walk test asserts every emitted `.js` file leads with the directive.

  **Dialog/PixelAlert centering no longer fights the motion presets (#617).** Under `GlyphMotionProvider`, the `scale`/`alert` presets animate `transform`, clobbering the stylesheet's `translate(-50%,-50%)` centering — the dialog jumped off-center during enter/exit (and the `alert` preset double-translated on x). Modal surfaces now position without transform entirely: `Dialog` centers with `inset-0` + auto margins (+ `h-fit`), `PixelAlert` with `left/right: 0` + `margin-inline: auto` + `fit-content` width, leaving `transform` free for motion. The `alert` variants no longer bake `x: "-50%"` into their poses (behavioral: consumers who centered a surface with `left: 50%` and relied on that baked offset must switch to inset + auto-margin centering). `Drawer` was audited clean — it anchors with edge utilities and its slide presets rest at x/y 0. Consumer workarounds (e.g. forcing `motion="fade"`) can be removed.

## 0.2.0

### Minor Changes

- e868c96: G0 infrastructure: motion-free core, icon tree-shaking fix, test infra, docs.

  **Motion-free core.** The top-level `@mythxengine/glyphkit` entry no longer imports framer-motion anywhere in its module graph (JS _and_ `.d.ts`) — `framer-motion` is back to an optional peer, as 0.1.0 intended and the 0.1.1 changelog promised. Motion-capable components (`Button`, `Card`, `Dialog`, `Drawer`, `Icon`, `PixelToast`) render static DOM by default and read an injected motion runtime from context: mount `GlyphMotionProvider` (new, from `@mythxengine/glyphkit/motion`) once near the app root and the same components animate with their retro presets — no prop changes. The `motion` prop and animation passthrough props remain accepted everywhere and degrade gracefully (stripped before the DOM) when no runtime is mounted. A dist-graph test enforces the invariant at build time.

  **Icon registration vs tree-shaking.** Built-in icon catalogs (UI/condition/genre) no longer register via module side effects (which `"sideEffects": false` allowed bundlers to drop, breaking `<Icon>` lookups). The registry now lazily registers the defaults on first read; custom `registerIcon`/`registerIcons` entries always win over defaults regardless of ordering. New `registerDefaultIcons()` for explicit eager registration.

  **Test infrastructure.** The package now has a `test` script (vitest, wired into turbo with a build-before-test override): cn utility, css-generator output sanity, theme registry (8 presets), icon registry lazy-registration semantics, motion-preset drift guards, SSR/static-render API-compat tests, and the motion-free dist-graph test.

  **Docs.** README: preset table updated 5 → 8 (deadband-grim, cassette-retro, cassette-phosphor), motion-free consumer story, icons lazy-registration notes, and an "adding a component" recipe.

  Minor API additions (no breaking changes): `GlyphMotionProvider` / `glyphMotionRuntime` on `/motion`; `MotionRuntimeProvider`, `useMotionRuntime`, `stripMotionProps`, `GlyphMotionRuntime` + passthrough types, `BUTTON_MOTION_PRESETS` / `CARD_MOTION_PRESETS` / `DIALOG_MOTION_PRESETS` / `ICON_ANIMATION_PRESETS` on the top level; `registerDefaultIcons` on `/icons`. `ButtonProps`/`CardProps` now type animation passthrough props structurally instead of via framer-motion's `HTMLMotionProps`, so they typecheck without framer-motion installed.

- 386ffab: G1 static-parity components: eleven new motion-free primitives, all on the top-level entry.

  **New components** (cva variants + theme CSS vars + pixel utilities; static DOM, CSS transitions/keyframes only — the motion-free dist-graph invariant still holds):
  - `Progress` — determinate + indeterminate bar with optional pixel-segment mode, `label`/`showValue`; framer-free port of the `/motion` `PixelStatusBar`/`PixelSegmentBar` ideas and the frame surface's hand-rolled HP/stress bars.
  - `Spinner` — stepped pixel spinner (rides the shared `.animate-pixel-spin` generator utility), 4 sizes, 3 color variants.
  - `Chip` — dismissible tag on the Badge palette; dismiss button is keyboard-operable (Enter/Space natively, Delete/Backspace too).
  - `Avatar` + `AvatarGroup` — image with initials fallback; deterministic name→color hash ported from the frame surface's `InitialsAvatar` (exported as `avatarColor`); square pixel aesthetic, 5 sizes, "+N" overflow block.
  - `Switch` — `role="switch"` toggle, controlled + uncontrolled, label support, 3 sizes.
  - `Alert` — inline banner (info/success/warning/error), default variant glyphs from the icon registry, optional title/custom icon/dismiss; assertive role for error/warning, polite for the rest.
  - `Kbd` — keyboard key cap with a thick bottom edge.
  - `EmptyState` — icon/title/description/action slots plus an `arcade` variant (scanlines + blinking action slot — INSERT COIN).
  - `Stat` — label + pixel-font value + signed delta indicator (up/success, down/error, flat/muted).
  - `RadioGroup` — WAI-ARIA radio pattern: roving tabindex, arrow keys move + select, Home/End, disabled options skipped; square-in-square pixel glyphs.
  - `Toggle` + `ToggleGroup` — `aria-pressed` button and a joined single/multiple group with roving arrow-key focus.

  **Generator**: `generateUtilityCSS()` gains the `glyphkit-progress-sweep` keyframe (covered by the global reduced-motion rule). Spinner and the EmptyState arcade blink converge on the shared `pixel-spin` / `pixel-blink` pixel-animation utilities the generator already ships.

  **Packaging fix**: `"sideEffects": false` → `"sideEffects": ["**/*.css"]` so bundlers can never tree-shake a consumer's `import "@mythxengine/glyphkit/styles"`.

  No breaking changes.

- 78a9997: G2 overlays, disclosure, feedback: eight new motion-free components, the toast queue system, and the G3-review follow-ups. Final component batch before 0.2.0.

  **New components** (cva/theme CSS vars + pixel utilities; static DOM, CSS transitions/keyframes only — the motion-free dist-graph invariant still holds):
  - `AlertDialog` / `ConfirmDialog` — confirmation modal over `Dialog` with title/description/confirm/cancel API, `danger` variant, APG alertdialog semantics: focus trap while open, initial focus on the least-destructive action, focus returned on close, configurable Escape/overlay dismissal (overlay off by default).
  - `ToastProvider` + `useToast` + `Toaster` — FIFO toast queue over the `PixelToast` visuals: `maxVisible` cap, variants (info/success/warning/error/loading), per-toast duration + action button, `update()` for loading→result flows, pause-on-hover/focus, reduced-motion aware.
  - `Collapsible` / `CollapsibleContent` — disclosure with framer-free height animation (stepped `grid-template-rows: 0fr→1fr` + `visibility` transition so collapsed content leaves the a11y tree), `aria-expanded`/`aria-controls`.
  - `Accordion` — single/multiple modes composed from `CollapsibleContent`; APG accordion keyboard pattern (ArrowUp/Down between headers with wrap, Home/End), heading-wrapped buttons, labelled regions.
  - `ContextMenu` — right-click menu on the `DropdownMenuItem[]` model, opens at pointer coordinates clamped to the viewport (no portal, no floating-ui), Shift+F10/ContextMenu-key support, Escape/outside-click close, APG menu keyboard nav.
  - `Menubar` — horizontal bar of menus with the APG menubar pattern: roving tabindex, ArrowLeft/Right across the bar (wrapping; moves the open menu when one is open), Enter/Space/ArrowDown opens + focuses first item, Escape returns focus to the bar.
  - `Breadcrumb` — `nav` landmark, `aria-current="page"`, separator glyph, optional collapsed-middle `…` expander (`maxItems`).
  - `Pagination` — page buttons with sibling/boundary ellipsis ranges (`paginationRange` exported), prev/next, `aria-current`, `compact` variant.

  **Shared menu model**: `DropdownMenuItem` gains `danger?: boolean` (error-token styling); DropdownMenu/ContextMenu/Menubar all render through one internal `MenuList` with roving menu-item focus.

  **PixelToast**: inline `<style>` block removed — the loading blink now rides the generator-shipped `pixel-blink` keyframe, so the library injects zero raw CSS. Additive `variant` (status border + indicator, error escalates to `role="alert"`/assertive) and `inline` (in-flow rendering for the Toaster viewport) props; the standalone fixed-corner API is unchanged.

  **G3 review follow-ups**:
  - `SegmentClock`: with `onClick` it now renders a real control (`role="button"`, focusable, Enter/Space); every variant (incl. compact) carries an `aria-label` conveying filled/total plus paused/redacted state; non-interactive clocks are labelled `role="img"` graphics.
  - `PieClock` track color derives from `var(--surface, var(--background))` instead of hardcoded black, fixing light-scheme rendering.
  - `TypewriterText`: `onDone` is keyed by a reveal-session token instead of the text string — consecutive reveals of identical text re-fire correctly (`useTypewriter` result gains `session`).
  - Outcome-token contrast pins: `colors.<scheme>.outcome` now accepts a partial block, and six preset/scheme pairs pin computed hexes reaching ≥3:1 on the 20%-mix badge background (previously derived): alpha-complex/light success 1.62→3.07, kingdom-quest/light crit+partial 2.08→3.06, shadow-realm/dark failure 2.16→3.43, deep-dungeon/dark failure 2.54→3.45, deadband-grim/dark success 2.75→3.09, cassette-retro/dark failure 2.92→3.47 (failure pins also cover critical_failure at its 30% mix). Contrast is recomputed in unit tests so the pins can't regress.

  No breaking changes.

- 7749159: Batch G3 — TTRPG domain primitives, all motion-free (ported from the apps/web frame surface; consumer refactors land in Batch G4).

  **New components** (top-level entry, `Domain primitives` section):
  - `TypewriterText` + `useTypewriter` — character-reveal for narration/dialogue with click-to-skip, blinking cursor glyph, `onDone`, and screen-reader-safe full-text copy. Reduced-motion reveals instantly.
  - `SegmentClock` — situation clocks in `default` / `compact` / `pie` forms with countdown/progress modes, doom styling on full countdowns, paused (⏸ + dim) and redacted (`▓▓▓▓▓`, stage numbers withheld) treatments. CSS-only.
  - `OutcomeBadge` + `OUTCOME_TIERS` — the five-tier resolution vocabulary with tokenized colors, registry icons, and tier-specific mount animations via the injected motion runtime (static without one). Includes `isSuccessful` / `isPartialOrBetter` helpers.
  - `StakesChips` — position/effect (+ optional "WIT · hard" test line) readout in `inline` and bordered `chips` forms, with exported position color maps.
  - `GrainVignette` — theme-aware film-grain + vignette overlay wash (tints with `--background-primary`).
  - `useReducedMotion` / `getReducedMotionPreference` re-exported from the top level (framer-free; still available on `/motion`).

  **Theme system — outcome-tier tokens.** Every preset now emits `--outcome-critical-success/success/partial/failure/critical-failure` from both generator paths (`generateThemeCSS` + `generateCSSVariables`). Presets may pin explicit values via `colors.<scheme>.outcome`; otherwise tiers derive from the preset's status colors (crit-gold ← warning, success ← success, partial ← warning, failure/crit-failure ← error), matching how the app has always painted tiers. New `resolveOutcomeColors()` + `OUTCOME_CSS_VARS` exports.

  **Stylesheet — screen effects.** `@mythxengine/glyphkit/styles` (and `generateFullStylesheet`) now ship the stepped animation utilities (`.animate-pixel-pulse/bounce/blink/spin/fade-in/pop`) and the screen transitions (`.transition-pixel-scanline/flash/wipe/pixelate/glitch-*`), keyframes included — same class names as the app's `globals.css` so the G4 refactor is a deletion.

- f96e2bf: Combobox + Command palette — the final GlyphKit 0.2.0 component batch, built on a shared internal listbox core.

  **New components** (cva/theme CSS vars + pixel utilities; static DOM — the motion-free dist-graph invariant still holds; no portal, no floating-ui):
  - `Combobox` — APG editable combobox: `role="combobox"` text input + filterable `role="listbox"` popup with `aria-expanded`/`aria-controls`/`aria-activedescendant` (visual cursor — DOM focus stays in the input). ArrowDown/Up navigate with wrap-around and skip disabled options (ArrowUp from closed opens on the last option); Enter selects; Escape closes the popup first, then clears the combobox; Home/End remain text-editing keys (input caret, never the list cursor). Typeahead filtering is case-insensitive substring on the label by default with a `filter` prop to customize; the active option is kept while it survives the filter and snaps to the first enabled match when filtered out. Controlled (`value`/`onValueChange`) + uncontrolled (`defaultValue`); late-arriving async options resync the input label (without ever clobbering in-flight typing); a draft abandoned by focus departure reverts to the selected option's label (value untouched — native-`<select>` feel); `options: { value, label, disabled?, group? }[]` with `role="group"`-labelled non-focusable group headers; loading state (Spinner in the popup); "NO SIGNAL" pixel empty state (`emptyState` slot); string `placement` (`top`/`bottom`) positioned like `Popover`; styling consistent with `Select`/`Input` (theme-derived currentColor chevron, pixel borders, elevated popup surface).
  - `Command` — ⌘K-style palette on the same core: full-width filter input over an always-visible grouped result list; keyboard-first (the inline palette never traps Tab), per-item `onSelect`, optional `shortcut` rendered as `Kbd`, matched-substring highlighting, same empty-state slot. Query is controlled (`query`/`onQueryChange`) or uncontrolled (`defaultQuery`). Item identity defaults to the label; colliding labels are de-duplicated by occurrence index (unique DOM ids, keyboard/pointer agree) with a dev-mode warning suggesting an explicit `value`. Works standalone inline (bordered panel) and composed in a dialog.
  - `CommandDialog` — `Command` inside the existing `Dialog` (`closeOnSelect`), modal: Tab is trapped inside the dialog and focus returns to the opener on close (via the new Dialog `trapFocus`). Escape layering follows the G2 topmost-layer convention and is regression-tested: while a filter query is present, Escape #1 clears only the palette state (consumed with `stopPropagation` so the host Dialog survives); Escape #2 closes the dialog.

  **`Dialog` gains an opt-in `trapFocus` prop** (default false — existing consumers keep managing focus themselves): while open, Tab/Shift+Tab cycle inside the dialog, the first focusable element receives initial focus, and focus returns to the previously focused element on close. The trap shares one module-level stack with `AlertDialog`, so stacked modal surfaces compose (topmost owns Tab; covered traps suspend and resume).

  **Interaction hardening**: keyboard handlers on both surfaces ignore keydowns from an active IME composition session (`isComposing` / keyCode 229), so Enter/ArrowUp/ArrowDown while composing CJK text neither select nor move the cursor.

  **Shared core** (internal `listbox-core`, not exported except `defaultOptionFilter` + the `OptionFilter` type): `useListboxNav` active-descendant cursor hook (wrap, disabled-skip, identity-preserving reset when the visible set changes), group partitioning, match highlighting, and the shared option-row/group-header/empty-state fragments — `Combobox` and `Command` do not duplicate the navigation or filter logic. (`MenuList` could adopt the hook for its enabled-index bookkeeping later; noted, not refactored.)

  No breaking changes.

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
