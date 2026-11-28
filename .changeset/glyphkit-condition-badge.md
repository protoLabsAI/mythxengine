---
"@mythxengine/glyphkit": minor
---

New `ConditionBadge` and `ConditionList` domain primitives. Colour carries polarity only, through theme tokens with Badge's `color-mix` treatment: negative `--error`, positive `--success`, neutral `--foreground-muted`; label text is `--foreground` at `--typo-label`. Polarity defaults to a name lookup (`getConditionPolarity`, unknown → neutral) and can be set explicitly. The condition icon (`getConditionIconId`) carries identity. Sizes `default`, `compact` and `icon`; the `icon` size has an accessible name with the condition and duration (e.g. "Poisoned, 3 rounds"), and a clickable badge renders as a button. Pop in/out animates through the motion runtime when mounted, and not under reduced motion. Also exports `CONDITION_POLARITIES`, `CONDITION_POLARITY_BY_NAME`, `CONDITION_POLARITY_TOKENS`, `CONDITION_POLARITY_CLASSES` and `conditionAccessibleName`.
