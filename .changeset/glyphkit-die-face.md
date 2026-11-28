---
"@mythxengine/glyphkit": minor
---

New `DieFace` primitive: a square, pixel-bordered die face showing `value` in the pixel font (`sm` fits the 16px OutcomeCard banner, `default` is 32px; text never below `--typo-label`). It plays a short stepped tumble (8 × 60ms) through deterministic faces — `(value + i) % sides + 1`, no randomness — and always settles on `value`; with `tumble={false}` or `prefers-reduced-motion` the final face renders at once. Tones read theme tokens only: neutral `--foreground`/`--border`, critical-success `--outcome-critical-success` (fallback `--warning`), critical-failure `--outcome-critical-failure` (fallback `--error`). It is `role="img"` labelled `"d{sides} rolled {value}"`, with the changing digits `aria-hidden`. Also exports `DieFaceProps`, `DieFaceTone`, `DieFaceSize`, `DIE_FACE_TONE_CLASSES`, `DIE_FACE_TUMBLE_STEPS`, `DIE_FACE_STEP_MS` and `dieFaceTumbleValue`.
