---
"@mythxengine/glyphkit": minor
---

`PixelDialog` now provides complete modal semantics when it renders its overlay.

With `showOverlay` (the default) the dialog blocks the page, so its surface carries `role="dialog"` and `aria-modal="true"`, as `Dialog`, `AlertDialog`, and `Drawer` already do. Focus moves into the modal, Tab and Shift+Tab stay inside it, and focus returns to the prior control on close. Screen readers announce the labelled dialog, and app-level shortcuts that must stand down while a modal is open (a global Escape, say) can detect it. Role and modal attributes remain overridable through props, for example `role="alertdialog"` on a confirmation. Surfaces without an overlay, such as `PixelAlert`, keep their existing focus behavior.

Escape now closes the topmost `PixelDialog` by default. Nested dialogs share the focus-trap stack, so one keypress closes one layer and restores focus to that layer's opener. Set `closeOnEscape={false}` for a modal that must keep ownership of Escape without closing.

Released as a minor, not a patch: this changes the accessibility tree consumers see. `getByRole("dialog")` now matches `PixelDialog`, and assistive tech now treats the rest of the page as inert while one is open, which can change the results of downstream tests and screen-reader behaviour.
