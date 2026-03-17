# Phase 1: Update agent to emit frontend actions

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Modify the LangGraph agent to call CopilotKit frontend actions instead of using the `set_stage` tool.

Changes to `packages/agents/src/graph/builder.ts`:

- Configure CopilotKit to emit tool calls: add `emit_tool_calls: true` to copilotkit config
- Configure CopilotKit to emit messages: add `emit_messages: true`
- Add `copilotkit_emit_state()` calls at key state transitions (combat start, turn change, activity change)

Changes to `packages/agents/src/rpg-deep-agent.ts`:

- Remove import/usage of `set_stage` tool from the agent's tool list
- The LLM will now naturally call `showDiceRoll`, `showDialogue`, `showShop`, etc. as frontend actions registered in M2.2

Changes to `packages/agents/src/graph/state.ts`:

- Ensure `currentActivity` field is exposed in CopilotKit shared state
- Add any missing fields needed by the GameStateRenderer

The agent no longer needs the `set_stage` tool — CopilotKit's action system handles rendering.

---

## Tasks

### Files to Create/Modify

- [ ] `packages/agents/src/graph/builder.ts`
- [ ] `packages/agents/src/rpg-deep-agent.ts`
- [ ] `packages/agents/src/graph/state.ts`

### Verification

- [ ] Agent configured with emit_tool_calls and emit_messages
- [ ] set_stage tool removed from agent tool list
- [ ] copilotkit_emit_state called at key state transitions
- [ ] currentActivity exposed in CopilotKit shared state
- [ ] pnpm build passes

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
