---
"@mythxengine/glyphkit": minor
---

`StakesChips` renders stakes without a position or an effect. In `StakesDisplay`, `position` and `effect` are now optional, and each variant shows only what's present. A world without position and effect frames a roll by its test alone ("STR · hard").

Released as a minor, not a patch: widening `StakesDisplay` changes a public type. Code that reads `stakes.position` or `stakes.effect` from a `StakesDisplay` now has to handle `undefined`.
