# Phase 1: Fix clock payloads and character event safety

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Fix 3 critical event flow bugs:

1. **Clock payload mismatch (item 4)**: Emitter sends {clockId, clockName, stage, stagesRemaining} but consumers expect {id, name, segments, filled}. Align field names in `packages/tools/src/events/emitters.ts` to match what `use-game-event-feed.ts` and `use-game-state-sync.ts` expect.

2. **Duplicate character subscription (item 5)**: Two separate `subscribe()` calls on `session:{id}:character` channel at lines 150 and 169 of `use-game-state-sync.ts`. Merge into single subscription with unified handler.

3. **Unsafe CharacterSnapshot cast (item 6)**: TRAUMA_GAINED handler at line 193 of `use-game-state-sync.ts` creates partial object and casts to full CharacterSnapshot, losing HP/stress/conditions. Fix to merge trauma data into existing character state instead of replacing.

---

## Tasks

### Files to Create/Modify

- [ ] `packages/tools/src/events/emitters.ts`
- [ ] `apps/web/src/hooks/use-game-event-feed.ts`
- [ ] `apps/web/src/hooks/use-game-state-sync.ts`

### Verification

- [ ] Clock tick events render correctly in GameEventFeed with proper field names
- [ ] Single subscription on character channel in use-game-state-sync
- [ ] TRAUMA_GAINED events merge into existing character state without data loss
- [ ] pnpm build passes
- [ ] pnpm typecheck passes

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
