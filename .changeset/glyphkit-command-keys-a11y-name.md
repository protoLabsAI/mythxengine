---
"@mythxengine/glyphkit": minor
---

`Command`: item keys are now always unique — a duplicate's `#n` suffix is bumped past any key already in use, so an item whose own value is `X#1` no longer collides with a second `X`. The standalone `Command` now requires `aria-label` or `aria-labelledby` in its props type (`CommandProps = CommandBaseProps & CommandAccessibleName`), so its `role="combobox"` input always has an accessible name. `CommandDialog` keeps its "Command palette" default, and now honours `aria-labelledby` — it is forwarded to both the dialog and the palette input, and the default label is dropped so it cannot override the labelledby name. Also exports `CommandBaseProps` and `CommandAccessibleName`.
