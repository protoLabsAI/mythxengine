# Phase 3: Fix type casts and remove debug artifacts

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Fix 3 low-priority code quality issues:

1. **Inventory type safety (item 10)**: In `SoloView.tsx` lines 241/244/252, three `as any` casts access `.inventory` on CharacterSnapshot. Either extend CharacterSnapshot type in `@rpg-mcp/types` to include optional inventory field, or create a local interface that extends it.

2. **Debug console.log removal (item 11)**: Remove development logging from:
   - `use-rpg-agent.ts:37` (logs sessionId/worldId)
   - `SoloSessionContent.tsx:159` (logs item action)
   - `SoloSessionContent.tsx:212-214` (logs auto-start)
   - `use-game-state-sync.ts:243` (logs all GM events)

3. **Interrupt context validation (item 12)**: In PushRollForm.tsx:68, ResistConsequenceForm.tsx:79, PositionEffectForm.tsx:49, add Zod runtime validation for `interrupt.context` instead of bare `as unknown as XContext` casts. Import or define schemas matching the expected context shapes.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/components/views/SoloView.tsx`
- [ ] `apps/web/src/hooks/use-rpg-agent.ts`
- [ ] `apps/web/src/components/views/SoloSessionContent.tsx`
- [ ] `apps/web/src/hooks/use-game-state-sync.ts`
- [ ] `apps/web/src/components/interrupts/forms/PushRollForm.tsx`
- [ ] `apps/web/src/components/interrupts/forms/ResistConsequenceForm.tsx`
- [ ] `apps/web/src/components/interrupts/forms/PositionEffectForm.tsx`

### Verification

- [ ] No as any casts for inventory access in SoloView
- [ ] Zero console.log statements in listed files
- [ ] Interrupt form contexts validated with Zod schemas
- [ ] pnpm build passes
- [ ] pnpm typecheck passes

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 3 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 4
