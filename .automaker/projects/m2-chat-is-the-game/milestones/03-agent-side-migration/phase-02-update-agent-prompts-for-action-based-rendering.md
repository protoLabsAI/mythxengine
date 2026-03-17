# Phase 2: Update agent prompts for action-based rendering

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Update the agent prompt files to reference the new CopilotKit action-based rendering instead of set_stage.

Changes to `packages/prompts/src/raw/deep-agent/stage-control.md`:

- Replace all references to `set_stage` tool with instructions to call frontend actions
- Instead of 'set stage to combat', instruct agent to call `showAttackResult`, `requestCombatAction`
- Instead of 'set stage to dialogue', instruct to call `showDialogue`
- Instead of 'set stage to shop', instruct to call `showShop`
- Instead of 'set stage to narrative', instruct to include narrative as chat messages
- Rename file to `action-rendering.md`

Changes to `packages/prompts/src/raw/deep-agent/interrupt-guidelines.md`:

- Replace interrupt system references with CopilotKit action references
- Instead of 'send interrupt', instruct to call `requestPlayerAction`, `requestCombatAction`, etc.
- Explain that `renderAndWaitForResponse` actions pause the agent until the player responds
- Rename file to `player-interaction.md`

Changes to `packages/prompts/src/raw/deep-agent/system.md`:

- Update any references to stages or interrupts to use new action terminology

Changes to `packages/prompts/src/raw/deep-agent/phase-gameplay.md`:

- Update gameplay loop to reference actions instead of stages

---

## Tasks

### Files to Create/Modify

- [ ] `packages/prompts/src/raw/deep-agent/stage-control.md`
- [ ] `packages/prompts/src/raw/deep-agent/interrupt-guidelines.md`
- [ ] `packages/prompts/src/raw/deep-agent/system.md`
- [ ] `packages/prompts/src/raw/deep-agent/phase-gameplay.md`

### Verification

- [ ] No references to set_stage tool in any prompt file
- [ ] No references to interrupt system in any prompt file
- [ ] Action-based rendering instructions clear and complete
- [ ] Player interaction via renderAndWaitForResponse documented
- [ ] pnpm build passes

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
