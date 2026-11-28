---
"@mythxengine/glyphkit": minor
---

`SegmentClock` takes an optional `preview` count: the next `preview` segments after `filled` render as a cost preview (dashed `--warning` outline with a stepped flash; static under `prefers-reduced-motion` and on paused clocks), in every variant (the pie draws a dashed arc). The root carries `data-preview-count` and `data-preview-overflow`; when `filled + preview` exceeds `total` the overflow flag is `"true"` and the preview renders in `--error`. The accessible name gains ", N more if chosen" (plus ", overflows"). Redacted clocks ignore `preview`, and omitting it (or passing 0) leaves the markup unchanged.
