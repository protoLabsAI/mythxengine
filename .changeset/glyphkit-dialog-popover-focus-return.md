---
"@mythxengine/glyphkit": patch
---

Dialog returns focus to the previously focused element only after its exit animation completes (under `GlyphMotionProvider`), instead of while the dialog is still animating out. Popover now moves focus into its content on open (first focusable element, else the surface) and restores it on close; it stays non-modal (no Tab trap, not on the modal trap stack). The motion runtime's `AnimatePresence` contract gains `onExitComplete`.
