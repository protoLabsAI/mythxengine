---
"@mythxengine/glyphkit": minor
---

New `Table` primitive: `Table`, `TableHead`, `TableBody`, `TableRow`, `TableHeaderCell` and `TableCell` render the native table elements, forward their refs and pass native attributes through. `Table` takes `density` (`"default"` | `"compact"`), which sets the padding of every cell through context. `TableHeaderCell` takes `scope` (`"col"` by default, or `"row"`), and `TableCell`/`TableHeaderCell` take `numeric` to right-align with tabular figures. Header text is the pixel font at `--typo-label` and body text is `--typo-body`. Borders step down from `--border-medium` (frame and header rule) to `--border-thin` (row dividers), and all colours come from theme tokens. Also exports `TABLE_CELL_PADDING` and the prop types.
