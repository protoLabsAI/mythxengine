---
"@mythxengine/glyphkit": minor
---

`Popover` now requires an accessible name: pass exactly one of `aria-label` or `aria-labelledby`, which lands on its `role="dialog"` surface. A Popover without one fails typecheck. `DropdownMenu` labels its popover "Menu". `AlertDialog`'s `onConfirm` docs now say confirm calls `onConfirm` then `onOpenChange(false)`, so a caller that omits `onOpenChange` must close the dialog itself (#1035).
