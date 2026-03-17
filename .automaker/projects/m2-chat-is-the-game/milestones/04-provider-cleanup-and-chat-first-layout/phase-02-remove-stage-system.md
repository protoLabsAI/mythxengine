# Phase 2: Remove stage system

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Remove the stage-driven viewport now that CopilotKit actions handle all game rendering.

Delete files:

- `apps/web/src/contexts/StageContext.tsx`
- `apps/web/src/components/stage/MainStage.tsx`
- `apps/web/src/components/stage/WelcomeStage.tsx`
- `apps/web/src/components/stage/NarrativeStage.tsx`
- `apps/web/src/components/stage/RollStage.tsx`
- `apps/web/src/components/stage/MediaStage.tsx`
- `apps/web/src/components/stage/RestStage.tsx`
- `apps/web/src/components/stage/CommandBar.tsx`
- `apps/web/src/components/layouts/GameViewport.tsx`
- `packages/tools/src/stage/set-stage.ts`
- `packages/tools/src/stage/index.ts`

Preserve (used by CopilotKit actions):

- `DialogueStage.tsx` — rendered by showDialogue action
- `ShopStage.tsx` — rendered by showShop action
- `CombatStage.tsx` — rendered by combat actions

Move preserved stage components to `apps/web/src/components/game-cards/` to reflect their new role as inline chat cards.

Update imports:

- Remove StageProvider from provider stack
- Remove GameViewport from layout components
- Update any remaining imports to stage components

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/contexts/StageContext.tsx`
- [ ] `apps/web/src/components/stage/MainStage.tsx`
- [ ] `apps/web/src/components/stage/WelcomeStage.tsx`
- [ ] `apps/web/src/components/stage/NarrativeStage.tsx`
- [ ] `apps/web/src/components/stage/RollStage.tsx`
- [ ] `apps/web/src/components/stage/MediaStage.tsx`
- [ ] `apps/web/src/components/stage/RestStage.tsx`
- [ ] `apps/web/src/components/stage/CommandBar.tsx`
- [ ] `apps/web/src/components/layouts/GameViewport.tsx`
- [ ] `packages/tools/src/stage/set-stage.ts`
- [ ] `packages/tools/src/stage/index.ts`
- [ ] `apps/web/src/app/providers.tsx`

### Verification

- [ ] StageContext and GameViewport deleted
- [ ] Dead stage components deleted (Welcome, Narrative, Roll, Media, Rest, Command)
- [ ] Dialogue, Shop, Combat stages moved to game-cards/
- [ ] set_stage tool removed from tools package
- [ ] Provider stack updated without StageProvider
- [ ] pnpm build passes
- [ ] pnpm typecheck passes

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 2 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 3
