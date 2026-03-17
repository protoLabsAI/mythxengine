# Phase 1: SoloView chat integration + Storybook update

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Replace CopilotChat with custom chat backed by useGameChat(). Update Pixel\* components to local interfaces. Update Storybook.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/components/views/SoloView.tsx`
- [ ] `apps/web/src/components/chat/PixelAssistantMessage.tsx`
- [ ] `apps/web/src/components/chat/PixelUserMessage.tsx`
- [ ] `apps/web/src/components/chat/PixelChatInput.tsx`
- [ ] `stories/4-Game/GameChat.stories.tsx`

### Verification

- [ ] SoloView uses useGameChat() + GameChatMessages
- [ ] No CopilotChat import remains
- [ ] Pixel components use local interfaces
- [ ] Storybook stories pass
- [ ] Game event cards render inline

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
