---
"@mythxengine/glyphkit": patch
---

`Dialog` takes its accessible name from a rendered `DialogTitle`: the title gets a generated id (or keeps its own explicit `id`) and the surface's `aria-labelledby` points at it. An explicit `aria-label` or `aria-labelledby` on `Dialog` still wins. `Dialog` and `Drawer` now update the overlay-click open guard in a layout effect instead of during render.
