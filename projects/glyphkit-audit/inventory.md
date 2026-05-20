# GlyphKit Component Inventory & Gap Audit

**Date:** 2026-05-19
**Scope:** What `@mythxengine/glyphkit@0.1.0` actually ships, what nearby primitives live in `apps/web` that may belong in the lib, and where the broader codebase deviates from the system.
**Trigger:** Pre-publication audit — before tagging `@mythxengine/glyphkit` for external consumption we want a clear picture of what's in the box, what's missing, and what's incoherent.

**Related prior audits (read those first if relevant):**

- `docs/audits/ui-consistency-audit.md` — typography scale + theme-picker bugs in apps/web (305 lines, 2026-05-07). Covers the `--typo-*` system and the theme-var fix that's now in place.
- `docs/design-audit.md` — layout chrome inventory, route survey, IA proposals.
- `docs/audits/storybook-vs-app-audit.md` — story-coverage gaps (partially obsolete after the Storybook strip).

This audit is **complementary**, not a replacement — it's scoped to the publishable library surface and the lib↔app boundary.

---

## 1. What `@mythxengine/glyphkit` ships today

### Public exports — top-level (`@mythxengine/glyphkit`)

| Export                                                                                                    | Type      | Source                             | Notes                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `ThemeProvider`                                                                                           | component | `provider/ThemeProvider.tsx`       | Mounts theme context, writes CSS vars on `<html>`, persists to localStorage. Marked `"use client"`.           |
| `useTheme`                                                                                                | hook      | same                               | Returns `{ theme, themeId, colorScheme, setTheme, setColorScheme, transition, setTransition, isLoaded }`.     |
| `themeRegistry`                                                                                           | const     | `registry/theme-registry.ts`       | 5 genre presets keyed by id.                                                                                  |
| `kingdomQuestTheme` / `neonTerminalTheme` / `alphaComplexTheme` / `shadowRealmTheme` / `deepDungeonTheme` | const     | `registry/presets/*`               | Individual presets, re-exported.                                                                              |
| `createRegistry`, `getThemeDisplayInfo`                                                                   | helpers   | `registry/theme-registry.ts`       | Compose custom registries / get display metadata.                                                             |
| `ThemeSelector`, `ThemeToggle`                                                                            | component | `components/ThemeSelector.tsx`     | Dropdown + button-cycler. Use `useTheme` internally.                                                          |
| `Icon`                                                                                                    | component | `components/Icon.tsx`              | Registry lookup with SVG → emoji → "?" fallback chain. Optional cursor-variant animation.                     |
| `PixelToast`                                                                                              | component | `components/PixelToast.tsx`        | Fixed-position notification with action button + countdown. The only "fully styled" component in the package. |
| `generateFullStylesheet`, `generateCSSVariables`                                                          | utility   | `generator/css-generator.ts`       | Programmatic CSS string / inline-style object for SSR.                                                        |
| `hexToRgb`, `rgbToHex`, color-converter utilities                                                         | utility   | `generator/color-converter.ts`     | Color helpers.                                                                                                |
| `getIcon`, `registerIcon`, `getAllIconIds`, `getIconsByCategory`, `getIconEmoji`, `iconSizeMap`, …        | utility   | `icons/icon-registry.ts`           | Icon registry surface.                                                                                        |
| Theme + token Zod schemas                                                                                 | types     | `config/theme-config.ts`           | `PixelThemeConfig`, `ColorScheme`, `ThemePresetId`, `TransitionVariant`, etc.                                 |
| Transition variants                                                                                       | utility   | `transitions/pixel-transitions.ts` | `scanline`, `flash`, `wipe-left`, `pixelate`, `glitch` — CSS-based, not Framer.                               |

### `@mythxengine/glyphkit/motion`

| Export                                                                                                                                               | Type      | Notes                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------- |
| `PixelMotion`, `PixelMotionDiv/Button/Span/Section`                                                                                                  | component | Generic `motion.X` wrapper with `steps`, `duration`, `pixelSnap` props. Animation-only — **ships no visual styling**. |
| `PixelButton`                                                                                                                                        | component | `motion.button` + animation variants. **No color/border/padding** — bring your own `className`.                       |
| `PixelCard`, `PixelCardFan`                                                                                                                          | component | `motion.div` + selection/hover/fan animations. No styling.                                                            |
| `PixelDialog`, `PixelAlert`                                                                                                                          | component | Modal with overlay + entry/exit variants. No content styling.                                                         |
| `PixelStatusBar`, `PixelHealthBar`, `PixelSegmentBar`                                                                                                | component | Animated progress fills. Styled (the only motion components that paint).                                              |
| `PixelIcon`, `PixelCursor`, `PixelLoadingDots`, `PixelSpinner`                                                                                       | component | Animated text-character glyphs. Styled.                                                                               |
| `usePixelAnimation`, `usePixelSpring`, `useReducedMotion`                                                                                            | hook      | Animation control + accessibility.                                                                                    |
| `pixelEasing`, `pixelDurations`, `pixelSteps`, `pixelSpringPresets`                                                                                  | utility   | Easing primitives.                                                                                                    |
| `buttonVariants` / `pixelButtonVariants` / `neonButtonVariants` / `ghostButtonVariants` / `iconButtonVariants`                                       | variants  | + `buttonVariantPresets` map.                                                                                         |
| `cardVariants` / `selectableCardVariants` / `fanCardVariants` / `flipCardVariants` / `stackCardVariants` / `gridCardVariants`                        | variants  | + `cardVariantPresets`.                                                                                               |
| `slideTop/Bottom/Left/RightVariants` / `scaleVariants` / `fadeVariants` / `overlayVariants` / `alertVariants`                                        | variants  | + `dialogVariantPresets`.                                                                                             |
| `fillVariants` / `segmentVariants` / `damageVariants` / `lowHealthVariants` / `progressVariants` / `countdownVariants` / `regenVariants`             | variants  | + `statusBarVariantPresets`.                                                                                          |
| `blinkVariants` / `bobVariants` / `pulseVariants` / `spinVariants` / `arrowVariants` / `loadingDotVariants` / `attentionVariants` / `wiggleVariants` | variants  | + `cursorVariantPresets`.                                                                                             |
| Genre variants — `fantasy`, `scifi`, `paranoia`, `horror`, `dungeon`                                                                                 | variants  | TTRPG-flavored animation presets (e.g. `chestOpenVariants`, `hologramVariants`, `bloodDripVariants`).                 |

### `@mythxengine/glyphkit/icons`

Registry of ~200 SVG icons from pixelarticons, sliced into:

- **ui-icons** (~505 LOC) — navigation, actions, status, common UI (Outcome icons, Control mode icons, Ability icons, Session icons).
- **condition-icons** (~225 LOC) — TTRPG status conditions (poisoned, stunned, bleeding, etc.).
- **genre-icons** (~50 LOC) — genre → representative icon mapping.

### Theme tokens emitted at runtime

`generateCSSVariables` writes **both** of:

| Family                    | Names                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tailwind-indexed          | `--color-{primary,accent,secondary,success,error,warning,info}-{50…950}`                                                                                       |
| Structural                | `--background-{primary,secondary,tertiary}`, `--foreground-{primary,secondary,muted}`, `--surface-{primary,elevated,overlay}`                                  |
| Semantic shorthand        | `--primary`, `--accent`, `--background`, `--foreground`, `--surface`, `--error`, `--destructive`, `--success`, `--warning`, `--info`                           |
| Theme metadata            | `--theme-name`, `--theme-genre`                                                                                                                                |
| Pixel + animation         | `--grid-unit`, `--border-{thin,medium,thick}`, `--shadow-{inset,raised,glow}`, `--font-{pixel,terminal}`, `--timing-function`, `--duration-{fast,normal,slow}` |
| Clearance (Paranoia only) | `--clearance-{infrared,red,orange,yellow,green,blue,indigo,violet,ultraviolet}`                                                                                |

That dual emission (indexed + shorthand) is what bridges the gap to shadcn-style consumers. ✓ Confirmed working: `globals.css:232` explicitly notes the runtime overwrite contract.

---

## 2. What `apps/web` reimplements that could / should live in the lib

`apps/web/src/components/ui/` (16 files, ~1.7k LOC) — every file imports only `@/lib/utils` (`cn`). **None of these import `@mythxengine/glyphkit`** except `sw-update-toast.tsx` which wraps `PixelToast`.

### Generic primitives that arguably belong in `@mythxengine/glyphkit`

| `apps/web` file      | LOC | What it provides                                                                                                                                                                      | Migrate?                                                                                                       |
| -------------------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `button.tsx`         | 133 | shadcn-style `Button` with 8 variants (`default`, `destructive`, `outline`, `secondary`, `ghost`, `link`, `pixel`, `neon`, `clearance`) + 5 sizes. **Uses theme CSS vars correctly.** | **Yes — high value.** Pair it with `PixelButton` (animation only) or fold both into one Button that does both. |
| `badge.tsx`          | 80  | Variants + sizes.                                                                                                                                                                     | Yes.                                                                                                           |
| `card.tsx`           | 106 | Card + CardHeader/Title/Description/Content/Footer subcomponents.                                                                                                                     | Yes.                                                                                                           |
| `input.tsx`          | 63  | Themed `<input>`.                                                                                                                                                                     | Yes.                                                                                                           |
| `textarea.tsx`       | 62  | Themed `<textarea>`.                                                                                                                                                                  | Yes.                                                                                                           |
| `label.tsx`          | 62  | Themed `<label>`.                                                                                                                                                                     | Yes.                                                                                                           |
| `select.tsx`         | 75  | Native `<select>` styled. (Not Radix.)                                                                                                                                                | Yes.                                                                                                           |
| `separator.tsx`      | 49  | Horizontal/vertical divider.                                                                                                                                                          | Yes.                                                                                                           |
| `scroll-area.tsx`    | 86  | Custom-styled scrollbar wrapper.                                                                                                                                                      | Yes.                                                                                                           |
| `pixel-checkbox.tsx` | 163 | Square pixel checkbox with inner-fill (not checkmark). Uses `--typo-*` + grid.                                                                                                        | **Yes — true GlyphKit primitive.**                                                                             |
| `pixel-slider.tsx`   | 185 | Step-quantized slider with pixel handle.                                                                                                                                              | **Yes.**                                                                                                       |
| `pixel-tabs.tsx`     | 256 | Tabbed surface with bottom indicator.                                                                                                                                                 | **Yes.**                                                                                                       |
| `sidebar-header.tsx` | 113 | Header strip with connection-status badge.                                                                                                                                            | Borderline — small composition.                                                                                |

### App-specific, leave in apps/web

| File                    | Why it stays                                      |
| ----------------------- | ------------------------------------------------- |
| `connection-status.tsx` | Knows about MythxEngine multiplayer state shapes. |
| `offline-banner.tsx`    | Uses app's online/offline hook.                   |
| `sw-update-toast.tsx`   | PWA service-worker lifecycle.                     |
| `__tests__/*`           | App-internal tests.                               |

### `apps/web/src/components/fantasy/`

| File                        | What                                   | Migrate?                                                                                   |
| --------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------ |
| `PixelWindow.tsx` (87 LOC)  | Bordered surface with title bar.       | **Yes — clearly a primitive (window/frame).** Should become genre-aware, not fantasy-only. |
| `DialogueBox.tsx` (169 LOC) | Speech bubble with character portrait. | Borderline — could be a primitive but currently TTRPG-styled.                              |

---

## 3. Gaps — standard DS primitives that don't exist anywhere

Neither `@mythxengine/glyphkit` nor `apps/web/components/ui/` has these. They're standard expectations for any general-purpose component library and were called out by the Explore-agent sweep as zero-occurrence.

| Primitive                    | Priority | Status (2026-05-19)                                               |
| ---------------------------- | -------- | ----------------------------------------------------------------- |
| **Tooltip**                  | **High** | ✓ Shipped.                                                        |
| **Popover**                  | High     | ✓ Shipped.                                                        |
| **DropdownMenu**             | High     | ✓ Shipped (over Popover).                                         |
| **Form / FormField**         | Medium   | `interrupts/forms/*` components reimplement form patterns inline. |
| **Toast queue manager**      | Medium   | `PixelToast` is singleton — can't stack/queue multiple.           |
| **Skeleton loader**          | Medium   | ✓ Shipped (`Skeleton` + `SkeletonText`).                          |
| **Generic Drawer / Sheet**   | Medium   | ✓ Shipped (`Drawer` + Header/Title/Body/Footer).                  |
| **Avatar**                   | Low      | Currently emoji placeholders in CombatantCard.                    |
| **Progress**                 | Low      | `PixelHealthBar` covers most cases; could generalize.             |
| **Accordion**                | Low      | None used currently.                                              |
| **Command / CommandPalette** | Low      | No keyboard-driven nav today.                                     |
| **DatePicker**               | Low      | Not currently needed.                                             |

---

## 4. Incoherence & deviations

### 4.1 Two separate "Button" stories

- `@mythxengine/glyphkit/motion` exports `PixelButton` — pure animation wrapper, no styling.
- `apps/web/ui/button.tsx` — fully-styled shadcn Button with 8 visual variants, no animation.
- A consumer who wants "themed button with retro press animation" has to either stack them (`<PixelButton><Button>…</Button></PixelButton>`) or roll their own. Confusing both internally and for external consumers.

**Recommendation:** Either (a) extend `PixelButton` to accept visual variants from a `buttonVariants` cva, or (b) ship a `<Button>` in `@mythxengine/glyphkit` that bundles styling + animation. Don't ship two half-buttons.

Same pattern applies to `PixelCard` (animation-only) vs `card.tsx` (styled, no animation), and `PixelDialog` (animation-only) vs the absence of a styled dialog.

### 4.2 Naming convention drift

In `@mythxengine/glyphkit/motion`: 100% `Pixel*` prefix on components (`PixelButton`, `PixelDialog`, …), camelCase on utilities (`pixelEasing`, `pixelDurations`).

In `apps/web/ui/`: **3 of 13** use the `Pixel` prefix (`pixel-checkbox`, `pixel-slider`, `pixel-tabs`); the rest don't (`button`, `badge`, `input`, `label`, …).

**Pick one and migrate.** Recommendation: drop the `Pixel` prefix on the library side (just `Button`, `Card`, `Dialog`) since the package name _is_ GlyphKit. The prefix exists because back when these were animation wrappers next to shadcn primitives the name collision needed disambiguation; once styled components live in the lib, the namespace handles that.

### 4.3 Spacing grid drift — 528 occurrences

The system declares `--grid-unit: 8px`, but apps/web uses Tailwind's default 4px scale extensively: `gap-3` (12px), `px-3`, `py-5`, `gap-1`, etc. 528 such occurrences across the component tree; worst single offender is `world-browser/WorldBrowser.tsx` (13 violations).

This is the most expensive cleanup in raw count, but it's also the easiest to constrain going forward: a Tailwind config that maps the spacing scale to grid-unit multiples (`{1: 8px, 2: 16px, 3: 24px}` instead of `{1: 4px, 2: 8px, 3: 12px}`) would force compliance.

### 4.4 Typography bypass

Already covered in `docs/audits/ui-consistency-audit.md` (typography scale section). Summary: 241 raw `text-{xs,sm,base,lg,xl}` + 377 hardcoded `text-[Npx]` / inline `fontSize`. Concentrated in `game-events/*Card.tsx`, `chat/*`, `settings/*`, and `ui/*` Tailwind defaults. The `typo.*` helpers in `apps/web/src/lib/styles.ts` are the compliant path.

### 4.5 Hardcoded color literals — 41 across 19 files

Most are in `components/debug/MultiplayerDebugPanel.tsx` (15 instances — a deliberately green-terminal debug aesthetic). The remaining ~26 are scattered across game/chat/settings; individually low impact, collectively a coherence drag.

### 4.6 Raw framer-motion bypass — 2 files

- `components/menu/MenuCursor.tsx:3` — wraps an arrow glyph. Could move to `PixelIcon` with an `arrow` variant, but the inline use is small.
- `components/story-book/StoryBook.tsx:4` — custom bezier easing for page-turn animation. **Legitimate** — beyond what `PixelMotion`'s step-based variants cover. Worth documenting as an intentional escape hatch.

Both defensible. Add to the motion module's docs: "for animations outside the step-easing model, use Framer Motion directly".

### 4.7 Pixel-utility CSS classes live in apps/web, not the lib ✓ **RESOLVED 2026-05-19**

Previously, `apps/web/globals.css` owned `.border-pixel*`, `.shadow-pixel-*`, `.font-pixel`, `.effect-*`, reduced-motion, and focus-visible — none of which existed inside the published package.

**Fix applied:** added `generateUtilityCSS()` to `packages/mythx-theme/src/generator/css-generator.ts`, wired it into `generateFullStylesheet()`, and added a `scripts/build-styles.mjs` post-build step that emits a static `dist/styles.css` (~7 kB). Re-added `./styles` and `./styles.css` to the package exports map. External consumers can now `import "@mythxengine/glyphkit/styles"` once at app entry.

The static stylesheet bakes in kingdom-quest as a first-paint default and enables every effect class unconditionally so consumers can opt into `.effect-scanlines` / `.effect-glitch` on any theme.

### 4.8 Theme `storageKey` mismatch ✓ **RESOLVED 2026-05-19**

Default changed from `"mythx-theme"` to `"glyphkit-theme"`. apps/web continues to explicitly pass `storageKey="mythx-theme"` so its localStorage migration is a non-event.

### 4.9 Token naming bugs in the generator

`packages/mythx-theme/src/config/pixel-tokens.ts` defines `neonGlow` and `verySlow` as camelCase keys. The generator interpolates the raw key:

```ts
lines.push(`  --shadow-${key}: ${value};`); // key="neonGlow" → --shadow-neonGlow
```

Result: external tokens are `--shadow-neonGlow` (camelCase) and `--duration-verySlow` (camelCase). CSS / Tailwind convention is kebab-case (`--shadow-neon-glow`, `--duration-very-slow`).

Also: spacing tokens with fractional keys get underscore substitution — `--spacing-0_5: 4px`, `--spacing-1_5: 12px`, `--spacing-2_5: 20px`. Functional but unconventional.

**Fix:** rename source keys in `pixel-tokens.ts` to kebab-case (or have the generator kebab-case keys at emit time). Breaking change for any external consumer that already references `var(--shadow-neonGlow)`, but no one's published yet.

### 4.10 Color scale coverage is uneven across themes

`color-scales.ts` is the source of truth for the per-genre palettes:

| Palette  | primary | accent | secondary | success | error | warning | info |
| -------- | ------- | ------ | --------- | ------- | ----- | ------- | ---- |
| fantasy  | ✓       | ✓      | ✓         | ✓       | ✓     | —       | —    |
| scifi    | ✓       | ✓      | ✓         | ✓       | ✓     | ✓       | —    |
| paranoia | ✓       | ✓      | ✓         | ✓       | ✓     | ✓       | ✓    |
| horror   | ✓       | ✓      | ✓         | ✓       | ✓     | —       | —    |
| dungeon  | ✓       | ✓      | ✓         | ✓       | ✓     | —       | —    |

A component using `var(--warning)` will render correctly on `alpha-complex` and `neon-terminal` only; on the other three the var is unset and falls back. Same for `--info` (only paranoia has it).

**Fix:** either declare warning/info palettes for all 5 themes, or document the contract explicitly ("only `primary`, `accent`, `secondary`, `success`, `error` are guaranteed across themes; `warning` and `info` are theme-optional").

Either way the css-generator should also emit a `--warning: var(--accent)` (or similar) fallback for themes that lack it, so consumer code degrades visibly instead of vanishing.

### 4.11 Motion variant state vocabulary is bespoke per family

Each `motion/variants/*.ts` file invents its own state-name set:

| File            | States                                                                      |
| --------------- | --------------------------------------------------------------------------- |
| `button.ts`     | `initial`, `hover`, `tap`, `disabled`, `pulse`                              |
| `card.ts`       | `initial`, `hover`, `tap`, `selected`, `hidden`, `visible`, `enter`, `exit` |
| `dialog.ts`     | `hidden`, `visible`, `exit` (note: no `initial`)                            |
| `cursor.ts`     | `still`, `visible`, `blink`, `bob`, `pulse`, `spin`, `selected`             |
| `status-bar.ts` | `complete`, `countdown`, `counting`, `critical`, `damage`                   |

There's no shared state-vocabulary convention (e.g. always-`initial` + lifecycle states). Each component knows its own variants' names, so internally everything works — but it makes the variants harder to compose externally. Someone reaching for a custom `<PixelMotion variants={myVariants}>` has to read the source to know which lifecycle state name (`initial` vs `hidden` vs `still`) drives entry.

**Fix:** document the per-family vocabulary in `motion/variants/README.md` (or JSDoc on each `*VariantPresets` export). Lower priority — internal usage works fine.

`@mythxengine/glyphkit` defaults to `"mythx-theme"` (legacy name). External consumers will get a confusing localStorage key. Change default to `"glyphkit-theme"`.

---

## 5. Coherence ✓ — things that ARE working

- **No shadowed dialogs/toasts** in apps/web. `PixelDialog` and `PixelToast` are properly delegated to.
- **`rounded-*` discipline:** 356 uses, only 2 not `rounded-none`. Pixel-perfect adherence is strong.
- **CSS-var runtime contract**: ThemeProvider IS wired into `apps/web/src/app/(frontend)/SettingsProviders.tsx` line 60 (the Explore-agent report claimed it wasn't — that was wrong, the agent missed the route-group layout). The dual-namespace emit means apps/web's `var(--primary)` references work both pre-hydration (from `globals.css` static fallbacks) and post-hydration (from runtime CSS-var injection).
- **Icon registry** is solid and well-categorized.
- **Theme presets** all use the same shape (5 presets × consistent `PixelThemeConfig` schema). Adding a 6th theme would be straightforward.

---

## 6. Recommended next moves, prioritized

### P0 — required before serious external consumption

1. ~~Decide the Button/Card/Dialog story.~~ ✓ Decided 2026-05-19 — **Option A** (single composed primitive, drop `Pixel*` prefix). See `docs/dev/glyphkit-button-architecture.md`.
2. ~~Change default `storageKey` from `mythx-theme` to `glyphkit-theme`.~~ ✓ Done 2026-05-19.
3. ~~Ship pixel-utility CSS classes.~~ ✓ Done 2026-05-19 — `dist/styles.css` (~7.5 kB) shipped via `./styles` export. See §4.7.
4. ~~Fix token naming bugs~~ ✓ Done 2026-05-19. Generator now kebab-cases keys at emit (`neonGlow` → `--shadow-neon-glow`); JS source key for the shadow renamed to `neon` so it lines up with `globals.css`'s `--shadow-neon`. Spacing fractions still emit as `--spacing-0_5` (functional, intentionally not renamed).
5. ~~Decide color-scale contract~~ ✓ Done 2026-05-19 — filled `warning`/`info` for fantasy, horror, dungeon palettes; added `info` to scifi. All 5 themes now expose the full semantic spectrum.

### P1 — fill the obvious primitive gaps

6. ~~Migrate `apps/web/ui/{button,card,badge,input,textarea,label,select,separator,scroll-area,pixel-checkbox,pixel-slider,pixel-tabs}` into `@mythxengine/glyphkit`.~~ ✓ Done 2026-05-19. All 13 primitives now ship from the lib; apps/web `ui/*` files are thin re-export shims so existing consumers don't need changes.
7. ~~Migrate `apps/web/fantasy/PixelWindow` into `@mythxengine/glyphkit` as a generic `<Frame>`.~~ ✓ Done 2026-05-19. Generalized to 5 border variants (`default`, `ornate`, `tech`, `gothic`, `simple`); apps/web `PixelWindow` is now a shim wrapping `<Frame>`.
8. ~~Add `Tooltip`, `Popover`, `DropdownMenu`, `Drawer/Sheet`, `Skeleton` as new primitives.~~ ✓ Done 2026-05-19. All five shipped with Storybook stories. `Drawer` reuses the existing `slideTop/Bottom/Left/Right` motion variants. `DropdownMenu` is a thin styled layer over `Popover`. `Tooltip` and `Popover` share a no-portal positioning model (sibling of the trigger) for predictable stacking inside dialogs and lists.

### P2 — incoherence cleanups (not blocking)

9. **Drop `Pixel*` prefix on the library side** — partially done. New composed primitives (`Button`, `Card`, `Dialog`, `Frame`, `Tooltip`, `Skeleton`) use unprefixed names. Still prefixed: `PixelToast`, `PixelCheckbox`, `PixelSlider`, `PixelTabs`, `PixelMotion`, `PixelButton`/`PixelCard`/`PixelDialog`/`PixelStatusBar`/`PixelIcon` (the motion-only variants). Decision: prefixed names remain for the animation-only motion primitives (they're a distinct category); rename `PixelCheckbox/Slider/Tabs` only when a styled `Checkbox/Slider/Tabs` lands (TBD).
10. Constrain Tailwind spacing to `--grid-unit` multiples via tailwind config; let lint flag the existing 528 violations as a long-tail migration.
11. Continue the typography migration from `docs/audits/ui-consistency-audit.md`.
12. ~~Document the framer-motion escape hatch.~~ ✓ Done 2026-05-19 — added "Escape hatch" section to `packages/mythx-theme/README.md`.
13. ~~Document the per-family motion-variant state vocabulary~~ ✓ Done 2026-05-19 — added vocabulary table to `packages/mythx-theme/README.md`.

### P3 — nice-to-have

14. Bundle-size budget enforcement (publish currently ~850 kB unpacked, up from 700 kB — Button/Card/Dialog/Frame/Tooltip/Skeleton + CVA + tailwind-merge added).
15. Snapshot tests for the 5 theme CSS-var emissions to prevent regression.
16. Per-theme CSS file for SSR consumers who don't want runtime injection (extends the `dist/styles.css` work).

---

## 7. Wrap-up — autonomous session 2026-05-19

After the audit was written, an autonomous build session closed out all of
P0 and most of P1. Net result: the package now ships a real component
library, not just "tokens + motion + icons".

**Components added to `@mythxengine/glyphkit` (top-level export):**

| Name                                                                                                      | Source                    | Notes                                                                                                                 |
| --------------------------------------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                                                                  | `components/Button.tsx`   | 9 cva visual variants × 5 sizes; bundles motion via `motion` prop with `none` escape hatch + reduced-motion fallback. |
| `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`                         | `components/Card.tsx`     | 4 visual variants + selectable motion preset. Subcomponents mirror shadcn layout.                                     |
| `Dialog`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogBody`, `DialogFooter`, `DialogClose` | `components/Dialog.tsx`   | 4 visual variants × 5 sizes; centered surface with overlay; Escape-key close; `aria-modal`.                           |
| `Badge`, `Input`, `Textarea`, `Label`, `Select`, `Separator`, `ScrollArea`                                | individual files          | Direct ports from `apps/web/ui/*` with `cn` swapped to the lib's.                                                     |
| `PixelCheckbox`, `PixelSlider`, `PixelTabs`, `PixelTabPanel`                                              | individual files          | Direct ports; `Pixel*` prefix kept until styled equivalents land.                                                     |
| `Frame`                                                                                                   | `components/Frame.tsx`    | Generalizes the fantasy-only `PixelWindow`; 5 border variants tied to genre vocabulary.                               |
| `Tooltip`                                                                                                 | `components/Tooltip.tsx`  | Hover/focus tooltip; 4 placements; no portal (deliberate, simpler stacking).                                          |
| `Skeleton`, `SkeletonText`                                                                                | `components/Skeleton.tsx` | Stepped-shimmer placeholder. `glyphkit-skeleton-pulse` keyframe added to `dist/styles.css`.                           |

**Infrastructure added:**

- `src/lib/cn.ts` — `clsx + tailwind-merge` utility (added as direct deps).
- `class-variance-authority` added as a direct dep for cva-driven variant systems.
- `generateUtilityCSS()` in `css-generator.ts`, wired into `generateFullStylesheet()` and the new `scripts/build-styles.mjs` post-build step.
- `tokenKeyToCSS()` helper that kebab-cases JS-idiomatic camelCase keys at CSS emit, so `--shadow-neon`, `--duration-very-slow` line up with `globals.css` static fallbacks.
- New exports map entries: `./styles`, `./styles.css`.

**apps/web migrations applied (all shims):**

- `ui/{button,card,badge,input,textarea,label,select,separator,scroll-area,pixel-checkbox,pixel-slider,pixel-tabs}.tsx` → re-export from `@mythxengine/glyphkit`.
- `fantasy/PixelWindow.tsx` → re-exports `Frame` with a compatibility variant map.

**Verification at session close:**

- `pnpm --filter @mythxengine/glyphkit build` ✓ (ESM + DTS + CSS, 18 files in tarball)
- `pnpm --filter @mythxengine/web build` ✓ (Next.js full build)
- `pnpm build-storybook` ✓
- `npm pack --dry-run`: 145 kB packed, 851 kB unpacked

**Still outstanding (in priority order):**

1. `Popover`, `DropdownMenu`, `Drawer/Sheet` primitives (§3) — only `Tooltip` and `Skeleton` from that gap list shipped.
2. Tailwind spacing constraint (§4.3) — 528 grid-violation occurrences in apps/web; tackled via config change + lint, not file-by-file.
3. Typography migration continuation (§4.4) — see `docs/audits/ui-consistency-audit.md`.
4. JSDoc/README pass for the motion-variant state vocabulary (§4.11).
5. Migrate `apps/web/ui/sw-update-toast.tsx` callers off the wrapper (or fold it into PixelToast props).
6. Cleanup `apps/web/src/components/fantasy/DialogueBox.tsx` — only fantasy-flavored, decide whether it belongs in the lib.
7. CHANGELOG.md before first publish — currently the changeset entry covers it.

## Appendix — Methodology

- @mythxengine/glyphkit surface read directly from `packages/mythx-theme/src/` index files and component sources.
- apps/web coherence sweep delegated to an Explore agent (file paths and counts cross-checked). Agent's "ThemeProvider not wired" claim was incorrect and is excluded from this report.
- Existing related audits (`docs/audits/ui-consistency-audit.md`, `docs/design-audit.md`) referenced but not duplicated.
- This audit reflects the state at branch `fix/pure-split-prompt-conflicts`, post the rename + Storybook strip + autonomous build-out work.
