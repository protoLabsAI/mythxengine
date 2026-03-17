# Phase 2: Clean dead events and fix race conditions

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Fix 3 medium-priority event flow issues:

1. **Dead event types (item 7)**: Remove 11 event types defined in `packages/tools/src/events/channels.ts` that are never emitted: TIME_ADVANCED, SNAPSHOT_UPDATED, DEADLINE_ADDED, DEADLINE_EXPIRED, DEADLINE_REMOVED, PLAYER_JOINED, PLAYER_LEFT, INVESTIGATION_STARTED, EVIDENCE_ADDED, HYPOTHESIS_ADDED, CLUE_REVEALED, SCENE_ENTERED. Remove corresponding dead listeners in `use-game-state-sync.ts`.

2. **Auto-start deps (item 8)**: In `SoloSessionContent.tsx` line ~230, remove `state.characters` from useEffect dependency array — it changes on every character update causing wasteful re-runs. The `startMessageSentRef` guard prevents bugs but the effect fires too often.

3. **WebSocket onopen guard (item 9)**: In `EventBusContext.tsx` line ~139, add `wsRef.current === ws` check in onopen callback per CLAUDE.md WebSocket patterns. Prevents dev-only race conditions in React Strict Mode.

---

## Tasks

### Files to Create/Modify

- [ ] `packages/tools/src/events/channels.ts`
- [ ] `apps/web/src/hooks/use-game-state-sync.ts`
- [ ] `apps/web/src/components/views/SoloSessionContent.tsx`
- [ ] `apps/web/src/contexts/EventBusContext.tsx`

### Verification

- [ ] Dead event type definitions removed from channels.ts
- [ ] Dead event listeners removed from use-game-state-sync.ts
- [ ] Auto-start effect only depends on sessionId and lastUpdated
- [ ] WebSocket onopen checks wsRef.current === ws before processing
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
