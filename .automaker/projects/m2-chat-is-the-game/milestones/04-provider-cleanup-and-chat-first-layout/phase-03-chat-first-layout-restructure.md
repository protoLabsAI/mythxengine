# Phase 3: Chat-first layout restructure

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Restructure SoloView to make chat the primary game surface with sidebars for persistent state.

New layout structure:

```
┌──────────────────────────────────────────────────────┐
│ Left Sidebar        │ Center (Chat)    │ Right Sidebar     │
│ - Character panel   │ Game messages,   │ - Active clocks   │
│ - HP/stress bars    │ dice cards,      │ - Quest tracker   │
│ - Party roster      │ dialogue,        │ - Time display    │
│ - Combat status     │ shop, combat     │ - Map/location    │
│ - Inventory         │ all inline       │ - Recent events   │
│                     │                  │                   │
│ Driven by useCoAgent│ THE GAME IS HERE │ Driven by events  │
└──────────────────────────────────────────────────────┘
```

Modify `apps/web/src/components/views/SoloView.tsx`:

- Replace GameViewport (deleted) with CopilotChat as center content
- Move character display components to left sidebar
- Move game info components to right sidebar
- Keep GameEventFeed as right sidebar content (recent events log)

Modify `apps/web/src/components/views/SoloSessionContent.tsx`:

- Remove stage/viewport references
- Wire CopilotChat with session threadId
- Simplify auto-start logic

Modify `apps/web/src/components/layouts/GameSessionLayout.tsx`:

- Update to 3-column layout (sidebar-chat-sidebar)
- Make sidebars collapsible on mobile

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/components/views/SoloView.tsx`
- [ ] `apps/web/src/components/views/SoloSessionContent.tsx`
- [ ] `apps/web/src/components/layouts/GameSessionLayout.tsx`

### Verification

- [ ] CopilotChat is the center content area
- [ ] Character info in left sidebar
- [ ] Game state info in right sidebar
- [ ] No references to GameViewport or stages
- [ ] Layout responsive with collapsible sidebars
- [ ] pnpm build passes
- [ ] pnpm typecheck passes

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 3 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 4
