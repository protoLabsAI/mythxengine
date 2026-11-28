---
"@mythxengine/glyphkit": minor
---

`Command`: item keys are now always unique — a duplicate's `#n` suffix is bumped past any key already in use, so an item whose own value is `X#1` no longer collides with a second `X`. The standalone `Command` now requires `aria-label` or `aria-labelledby` in its props type (`CommandProps = CommandBaseProps & CommandAccessibleName`), so its `role="combobox"` input always has an accessible name. `CommandDialog` keeps its "Command palette" default. Also exports `CommandBaseProps` and `CommandAccessibleName`.
