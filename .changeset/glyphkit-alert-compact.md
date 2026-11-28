---
"@mythxengine/glyphkit": minor
---

`Alert` gains `density?: "default" | "compact"` (default `"default"`, markup unchanged). Compact is the one-line inline failure inside a panel: `px-2 py-1`, `gap-2`, a 16px (`xs`) icon, body text at `--typo-label` in `--foreground-primary` while the border and icon keep the variant colour. Compact renders no title; a `title` passed with compact is ignored. Roles are unchanged (error/warning → `alert`, info/success → `status`). Also exports the `AlertDensity` type.
