---
"@mythxengine/glyphkit": minor
---

`Dialog` now always traps focus while open: Tab/Shift+Tab cycle inside the dialog and focus returns to the previously focused element on close. The `trapFocus` prop is removed — drop it from any `<Dialog>` call. A new optional `initialFocusRef` prop chooses the element focused on open (default: the first focusable element). `AlertDialog` now uses it instead of running a second focus trap on the same surface.
