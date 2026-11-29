---
"@mythxengine/glyphkit": minor
---

Themes now emit three text-grade status tokens: `--error-text`, `--warning-text` and `--foreground-muted-text`, in both `generateThemeCSS` (stylesheet) and `generateCSSVariables` (runtime vars). Each is its base colour made readable as text on `--surface` (WCAG AA, ≥4.5:1): a base colour already at AA is emitted unchanged; otherwise it is mixed toward white or black by the smallest amount that reaches 4.6:1. A token is omitted when its source (`error[500]`, `warning[500]`, `foreground.muted`) is absent. Use `*-text` for status-coloured text on a surface; keep using `--error`, `--warning` and `--foreground-muted` for fills, borders and icons — those are unchanged. Also exports `resolveTextGradeColors` and `TEXT_GRADE_CSS_VARS`.
