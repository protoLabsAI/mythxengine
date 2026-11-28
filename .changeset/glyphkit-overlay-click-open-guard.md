---
"@mythxengine/glyphkit": patch
---

`Dialog` and `Drawer`: a click on the overlay while the surface is closing (its exit animation still running) no longer calls `onClose` a second time. The overlay now requests close only while `open` is true, matching the Escape guard.
