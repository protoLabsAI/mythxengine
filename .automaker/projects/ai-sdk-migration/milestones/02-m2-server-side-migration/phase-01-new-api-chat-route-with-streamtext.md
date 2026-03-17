# Phase 1: New /api/chat route with streamText()

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Chat API route accepting { messages, sessionId, worldPackId } returning SSE via streamText(). AI SDK provider for model, toAISDKTools for tools, maxSteps for loop. Client-side tools for interactive actions. Separate /api/chat/world-gen route.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/app/api/chat/route.ts`
- [ ] `apps/web/src/app/api/chat/world-gen/route.ts`
- [ ] `apps/web/src/app/api/chat/tools.ts`
- [ ] `apps/web/src/app/api/chat/system-prompt.ts`

### Verification

- [ ] POST /api/chat streams SSE response
- [ ] Agent loop via streamText maxSteps
- [ ] All 116 tools callable through adapter
- [ ] 6 interactive tools as client-side (no execute)
- [ ] World gen at /api/chat/world-gen
- [ ] Integration test passes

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
