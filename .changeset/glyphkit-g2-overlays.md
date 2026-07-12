---
"@mythxengine/glyphkit": minor
---

G2 overlays, disclosure, feedback: eight new motion-free components, the toast queue system, and the G3-review follow-ups. Final component batch before 0.2.0.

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
