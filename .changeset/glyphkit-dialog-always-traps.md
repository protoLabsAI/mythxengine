---
"@mythxengine/glyphkit": minor
---

`Dialog` now always traps focus while open: Tab/Shift+Tab cycle inside the dialog and focus returns to the previously focused element on close. The `trapFocus` prop is removed — drop it from any `<Dialog>` call. A new optional `initialFocusRef` prop chooses the element focused on open (default: the first focusable element). `AlertDialog` now uses it instead of running a second focus trap on the same surface.

`Dialog` no longer closes on Escape through its own `window` keydown listener. Escape now goes through the shared focus-trap stack, so with stacked Dialogs/AlertDialogs one press closes only the topmost, and a held key never closes a second layer. `Popover` consumes Escape ahead of a host Dialog (from inside the popover via its wrapper, and from elsewhere via a document capture listener), so Escape closes the popover first and the dialog on the next press.
