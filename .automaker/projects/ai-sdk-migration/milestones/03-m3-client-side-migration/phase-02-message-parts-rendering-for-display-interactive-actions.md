# Phase 2: message.parts rendering for display + interactive actions

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Replace useCopilotAction with message.parts rendering. Each tool part maps to its card with typed Zod input. Interactive actions use client-side tool + addToolOutput + sendAutomaticallyWhen. Replace useCoAgentStateRender with WebSocket state subscription.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/components/chat/GameChatMessages.tsx`
- [ ] `apps/web/src/hooks/use-game-event-actions.tsx`
- [ ] `apps/web/src/hooks/use-game-interaction-actions.tsx`
- [ ] `apps/web/src/hooks/use-game-state-render.tsx`
- [ ] `apps/web/src/hooks/use-interactive-tool.ts`

### Verification

- [ ] All 11 display actions render via message.parts
- [ ] Tool inputs typed from Zod schemas
- [ ] All 6 interactive actions block via addToolOutput
- [ ] Progressive loading states work
- [ ] Agent state via WebSocket events
- [ ] No renderAndWaitForResponse remains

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
