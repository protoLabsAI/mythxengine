---
"@mythxengine/glyphkit": minor
---

Batch G3 — TTRPG domain primitives, all motion-free (ported from the apps/web frame surface; consumer refactors land in Batch G4).

**New components** (top-level entry, `Domain primitives` section):

- `TypewriterText` + `useTypewriter` — character-reveal for narration/dialogue with click-to-skip, blinking cursor glyph, `onDone`, and screen-reader-safe full-text copy. Reduced-motion reveals instantly.
- `SegmentClock` — situation clocks in `default` / `compact` / `pie` forms with countdown/progress modes, doom styling on full countdowns, paused (⏸ + dim) and redacted (`▓▓▓▓▓`, stage numbers withheld) treatments. CSS-only.
- `OutcomeBadge` + `OUTCOME_TIERS` — the five-tier resolution vocabulary with tokenized colors, registry icons, and tier-specific mount animations via the injected motion runtime (static without one). Includes `isSuccessful` / `isPartialOrBetter` helpers.
- `StakesChips` — position/effect (+ optional "WIT · hard" test line) readout in `inline` and bordered `chips` forms, with exported position color maps.
- `GrainVignette` — theme-aware film-grain + vignette overlay wash (tints with `--background-primary`).
- `useReducedMotion` / `getReducedMotionPreference` re-exported from the top level (framer-free; still available on `/motion`).

**Theme system — outcome-tier tokens.** Every preset now emits `--outcome-critical-success/success/partial/failure/critical-failure` from both generator paths (`generateThemeCSS` + `generateCSSVariables`). Presets may pin explicit values via `colors.<scheme>.outcome`; otherwise tiers derive from the preset's status colors (crit-gold ← warning, success ← success, partial ← warning, failure/crit-failure ← error), matching how the app has always painted tiers. New `resolveOutcomeColors()` + `OUTCOME_CSS_VARS` exports.

**Stylesheet — screen effects.** `@mythxengine/glyphkit/styles` (and `generateFullStylesheet`) now ship the stepped animation utilities (`.animate-pixel-pulse/bounce/blink/spin/fade-in/pop`) and the screen transitions (`.transition-pixel-scanline/flash/wipe/pixelate/glitch-*`), keyframes included — same class names as the app's `globals.css` so the G4 refactor is a deletion.
