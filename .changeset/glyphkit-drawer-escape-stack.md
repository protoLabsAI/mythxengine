---
"@mythxengine/glyphkit": patch
---

`Drawer` now joins the shared focus-trap stack (like `Dialog`): it traps Tab/Shift+Tab while open, restores focus on close, and handles Escape through the stack, so one Escape closes only the topmost stacked modal. Before this, a Drawer opened over a Dialog or another Drawer closed every layer on a single Escape (#1015).
