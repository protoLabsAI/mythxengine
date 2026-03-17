# Phase 1: useGameChat hook + AgentProvider

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create useGameChat() wrapping AI SDK useChat(). Create AgentProvider replacing CopilotProvider. Wire auto-start. Remove useCopilotReadable — pass context via request body.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/hooks/use-game-chat.ts`
- [ ] `apps/web/src/app/providers.tsx`
- [ ] `apps/web/src/components/views/SoloSessionContent.tsx`
- [ ] `apps/web/src/hooks/use-rpg-agent.ts`
- [ ] `apps/web/src/hooks/use-world-gen-agent.ts`
- [ ] `apps/web/src/hooks/use-participant-context.ts`

### Verification

- [ ] useGameChat() returns messages, sendMessage, stop, isStreaming
- [ ] AgentProvider replaces CopilotProvider
- [ ] Auto-start sends SYSTEM:START on load
- [ ] Context passed via request body
- [ ] No @copilotkit/react-core imports remain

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
