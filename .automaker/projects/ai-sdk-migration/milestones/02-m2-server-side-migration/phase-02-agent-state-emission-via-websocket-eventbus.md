# Phase 2: Agent state emission via WebSocket EventBus

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Replace copilotkitEmitState() with WebSocket EventBus events. Remove CopilotKit middleware from agent definitions. Delete copilotkit-sdk.d.ts.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/app/api/chat/state-emitter.ts`
- [ ] `packages/agents/src/graph/builder.ts`
- [ ] `packages/agents/src/rpg-deep-agent.ts`
- [ ] `packages/agents/src/world-gen-agent.ts`
- [ ] `packages/agents/src/copilotkit-sdk.d.ts`

### Verification

- [ ] copilotkitEmitState replaced with EventBus publish
- [ ] CopilotKit middleware removed from both agents
- [ ] copilotkit-sdk.d.ts deleted
- [ ] State updates appear on WebSocket channel
- [ ] Build passes with no @copilotkit/sdk-js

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
