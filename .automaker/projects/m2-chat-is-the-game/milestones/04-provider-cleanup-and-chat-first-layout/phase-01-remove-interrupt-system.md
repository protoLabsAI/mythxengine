# Phase 1: Remove interrupt system

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Remove the custom interrupt system now that CopilotKit actions handle all player choices.

Delete files:

- `apps/web/src/contexts/InterruptContext.tsx`
- `apps/web/src/components/interrupts/InterruptOverlay.tsx`
- `apps/web/src/components/interrupts/InterruptRouter.tsx`
- `apps/web/src/components/interrupts/forms/` (all 9 form files — they're now rendered via CopilotKit actions)
- `packages/tools/src/interrupts/send-interrupt.ts`
- `packages/tools/src/interrupts/index.ts`
- `packages/agents/src/interrupt-coordinator.ts`

Update imports:

- Remove InterruptProvider from `apps/web/src/app/providers.tsx`
- Remove interrupt imports from any view components that reference them
- Remove send-interrupt from tools package exports

IMPORTANT: The form COMPONENTS (PushRollForm, CombatActionForm, etc.) are now rendered by the CopilotKit interactive actions from M2.2. They should NOT be deleted — only the interrupt infrastructure wrapping them.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/contexts/InterruptContext.tsx`
- [ ] `apps/web/src/components/interrupts/InterruptOverlay.tsx`
- [ ] `apps/web/src/components/interrupts/InterruptRouter.tsx`
- [ ] `apps/web/src/app/providers.tsx`
- [ ] `packages/tools/src/interrupts/send-interrupt.ts`
- [ ] `packages/tools/src/interrupts/index.ts`
- [ ] `packages/agents/src/interrupt-coordinator.ts`

### Verification

- [ ] InterruptContext and InterruptOverlay deleted
- [ ] InterruptRouter deleted
- [ ] send-interrupt tool removed from tools package
- [ ] interrupt-coordinator removed from agents package
- [ ] Form components preserved (used by CopilotKit actions)
- [ ] Provider stack updated without InterruptProvider
- [ ] pnpm build passes
- [ ] pnpm typecheck passes

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 1 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 2
