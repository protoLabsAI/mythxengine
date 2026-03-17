# Phase 3: Register agent state renderer

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create `apps/web/src/hooks/use-game-state-render.ts` that uses `useCoAgentStateRender` to display persistent game status in the chat.

The hook subscribes to the RPG agent's state and renders status indicators:

- When `state.currentActivity === 'resolving_combat'` → show combat round indicator
- When `state.currentActivity === 'generating_content'` → show thinking spinner
- When `state.currentActivity === 'awaiting_input'` → show waiting indicator
- Show active character HP/stress summary from agent state
- Show active situation clocks from agent state

Create a `<GameStateRenderer />` component that calls the hook and renders a compact status bar. Mount alongside GameEventActions in the provider stack.

This provides ambient game state without requiring tool calls — the agent just updates its internal state and the UI reflects it.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/hooks/use-game-state-render.ts`
- [ ] `apps/web/src/app/providers.tsx`

### Verification

- [ ] useCoAgentStateRender subscribed to RPG agent state
- [ ] Status indicators render for combat, thinking, and waiting states
- [ ] GameStateRenderer component mounted in provider stack
- [ ] No new tool calls required — driven by agent state changes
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
