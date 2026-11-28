---
"@mythxengine/glyphkit": patch
---

`Drawer` keeps its focus trap through the exit animation, like `Dialog`: under a motion runtime, Tab stays inside the panel and focus returns to the opener only after `AnimatePresence` finishes the exit, instead of jumping out the moment `open` turns false. Escape no longer calls `onClose` again while the drawer is exiting. Without a motion runtime, focus still returns immediately on close.
