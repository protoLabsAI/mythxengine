---
"@mythxengine/glyphkit": minor
---

New `Field` wrapper: renders a pixel `Label` tied to its single child control and clones that control to inject `id` (the `id` prop, else the child's own `id`, else a generated one), `aria-describedby` (the hint and error ids that are present, appended to any the child already has), `aria-invalid` when `error` is set, and `required`/`aria-required` when `required` is set. The hint uses `--foreground-muted`; the error uses `--error` and has `role="alert"`. Also exports `FieldProps`.
