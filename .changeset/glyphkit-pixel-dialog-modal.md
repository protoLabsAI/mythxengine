---
"@mythxengine/glyphkit": minor
---

`PixelDialog` announces itself as a modal dialog when it renders its overlay.

With `showOverlay` (the default) the dialog blocks the page, so its surface now carries `role="dialog"` and `aria-modal="true"`, as `Dialog`, `AlertDialog`, and `Drawer` already do. Screen readers now announce it as a dialog, and app-level shortcuts that must stand down while a modal is open (a global Escape, say) can detect it. Both attributes can be overridden through props, for example `role="alertdialog"` on a confirmation. Surfaces without an overlay, such as `PixelAlert`, are unchanged.

Released as a minor, not a patch: this changes the accessibility tree consumers see. `getByRole("dialog")` now matches `PixelDialog`, and assistive tech now treats the rest of the page as inert while one is open, which can change the results of downstream tests and screen-reader behaviour.
