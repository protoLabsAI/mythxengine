# Phase 1: Register display event actions

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create `apps/web/src/hooks/use-game-event-actions.ts` that registers all existing game event card components as CopilotKit actions with `render` prop.

Register these actions using `useCopilotAction`:

- `showDiceRoll` → renders DiceRollCard component
- `showTestOutcome` → renders TestOutcomeCard component
- `showAttackResult` → renders AttackResultCard component
- `showCharacterUpdate` → renders CharacterUpdateCard component
- `showStressChange` → renders StressChangeCard component
- `showClockTick` → renders ClockTickCard component

Each action defines parameters matching the card's props (using CopilotKit's parameter schema format). The `render` function returns the existing card component with those props.

Create a `<GameEventActions />` wrapper component that calls all 6 hooks. Mount it inside the CopilotKit provider in `apps/web/src/app/providers.tsx`.

IMPORTANT: Use local type interfaces for CopilotKit — do NOT import types from @copilotkit packages directly (they change between versions).

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/hooks/use-game-event-actions.ts`
- [ ] `apps/web/src/app/providers.tsx`

### Verification

- [ ] 6 display actions registered via useCopilotAction with render prop
- [ ] GameEventActions component mounted in provider stack
- [ ] Actions use existing card components without modification
- [ ] Local CopilotKit type interfaces used (no direct type imports)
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
