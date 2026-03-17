# Phase 2: Register interactive choice actions

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create `apps/web/src/hooks/use-game-interaction-actions.ts` that registers player choice components as CopilotKit actions with `renderAndWaitForResponse`.

Register these interactive actions:

- `showDialogue` → renders DialogueStage inline with response options. Uses `renderAndWaitForResponse` so agent pauses until player picks a dialogue option. The `respond()` callback sends the chosen option back.
- `showShop` → renders ShopStage inline. Agent pauses until player finishes shopping (buy items or leave). The `respond()` callback sends purchase decisions.
- `requestCombatAction` → renders CombatActionForm inline. Agent pauses until player chooses attack/defend/skill/item/flee. The `respond()` callback sends the action.
- `requestPlayerAction` → renders PlayerActionForm inline for free-form actions. Agent pauses for text input.
- `requestConfirmation` → renders ConfirmationForm inline for yes/no choices.
- `requestSelection` → renders SelectionForm inline for multiple-choice.

Reuse existing form/stage components. Add to the GameEventActions wrapper component.

IMPORTANT: The `renderAndWaitForResponse` pattern means the agent thread blocks until `respond()` is called. This replaces the entire InterruptContext flow.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/hooks/use-game-interaction-actions.ts`
- [ ] `apps/web/src/hooks/use-game-event-actions.ts`

### Verification

- [ ] 6 interactive actions registered with renderAndWaitForResponse
- [ ] Existing form and stage components reused without modification
- [ ] respond() callback wired to send player choice back to agent
- [ ] Actions integrated into GameEventActions wrapper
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
