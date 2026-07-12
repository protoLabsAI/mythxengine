---
"@mythxengine/glyphkit": minor
---

G1 static-parity components: eleven new motion-free primitives, all on the top-level entry.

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
