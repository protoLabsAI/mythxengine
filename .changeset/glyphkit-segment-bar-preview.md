---
"@mythxengine/glyphkit": minor
---

`PixelSegmentBar` takes an optional `preview` count: the next `preview` segments after `value` render as a cost preview (dashed `--warning` outline with a stepped flash; static under `prefers-reduced-motion`). When `value + preview` exceeds `max`, the bar root sets `data-preview-overflow="true"` and every preview segment renders in `--error`. `renderSegment` now also receives `preview` and `previewOverflow`, and the `PixelSegmentRenderProps` type is exported from `@mythxengine/glyphkit/motion`.
