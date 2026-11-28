---
"@mythxengine/glyphkit": minor
---

`PixelSegmentBar` gains load-meter options. `capacity?: number` renders max(value, capacity) segments (extended further when a `preview` runs past both), draws a capacity mark after segment `capacity` (`--foreground-secondary`, `--border-medium` wide), paints filled segments past it in a static hatched `--error` style and sets `data-capacity` / `data-over-capacity` on the root; a preview that crosses the mark is an overflow. `meter?: { label }` adds `role="meter"` with `aria-label`, `aria-valuemin=0`, `aria-valuemax` (capacity ?? max), `aria-valuenow` and `aria-valuetext` ("N of C", or "Over-encumbered, N of C"). `PixelSegmentRenderProps` gains `overCapacity`. Without either prop the markup is unchanged.
