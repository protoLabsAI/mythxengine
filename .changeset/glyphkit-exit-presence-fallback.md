---
"@mythxengine/glyphkit": patch
---

`Dialog` and `Drawer` now end their exit (focus trap, trap-stack entry and focus restore) after a bounded 1s fallback when a custom `GlyphMotionRuntime` never calls `AnimatePresence`'s `onExitComplete`. Before this, such a runtime left the focus trap active forever after close (#1139).
