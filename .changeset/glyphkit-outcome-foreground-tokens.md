---
"@mythxengine/glyphkit": minor
---

Add on-tier text tokens for filled outcome banners: `--outcome-<tier>-foreground` for all five tiers (exported as `OUTCOME_FOREGROUND_CSS_VARS`, resolved by `resolveOutcomeForegroundColors`), emitted by both `generateThemeCSS` and `generateCSSVariables`. Each foreground is derived as the highest-WCAG-contrast candidate among the scheme foreground, scheme background, black and white (always ≥4.5:1), and can be pinned per tier via `colors.<scheme>.outcome.foreground`. `OutcomeColorOverridesSchema` is now strict.
