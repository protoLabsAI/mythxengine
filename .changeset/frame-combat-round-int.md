---
"@mythxengine/types": patch
---

`FrameCombatSchema.round` rejects fractional and negative rounds, matching `CombatSnapshotSchema.round`. `TestResolvedEventSchema` (now exported) types its `outcome` with the shared `OutcomeTierSchema` instead of an inline copy of the five tiers; `OutcomeTierSchema` moved to a zod-only leaf module (`outcome-tier.ts`) so `snapshots.ts` can use it without an import cycle, and is still exported from `frames.ts`.
