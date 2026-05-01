# M0: Foundation

**Status**: 🔴 Critical - BLOCKS all other work
**Duration**: 2-3 weeks
**Dependencies**: None - START HERE
**Parallel Work**: None - Must complete sequentially

---

## Overview

M0 establishes the foundational mechanics and design system that all subsequent work depends on. **Nothing in M1-M4 can proceed until M0 is complete** because the engine mechanics don't exist yet.

### Why This Blocks Everything

```
WITHOUT M0:
❌ Can't build stress UI → stress mechanics don't exist
❌ Can't show outcomes → three-tier system doesn't exist
❌ Can't display GM moves → GM move system doesn't exist
❌ Can't set position/effect → framing system doesn't exist
❌ Can't use icons → icon system incomplete

WITH M0:
✅ Engine returns outcomes + GM moves
✅ Tools support stress mechanics
✅ All components have proper icons
✅ TypeScript types are complete
✅ Frontend can confidently build against stable API
```

---

## Phases

| Phase | File                                                       | Duration  | Dependencies    | Owner    |
| ----- | ---------------------------------------------------------- | --------- | --------------- | -------- |
| 1     | [phase-1-engine-overhaul.md](./phase-1-engine-overhaul.md) | 1.5 weeks | None            | Backend  |
| 2     | [phase-2-type-system.md](./phase-2-type-system.md)         | 0.5 weeks | Phase 1         | Backend  |
| 3     | [phase-3-icon-system.md](./phase-3-icon-system.md)         | 1 week    | None (parallel) | Frontend |

**Critical Path**: Phase 1 → Phase 2
**Parallel**: Phase 3 can run alongside Phase 1-2

---

## Success Criteria

M0 is **complete** when:

### Engine Tests Pass

```bash
# All tests green
pnpm --filter @mythxengine/engine test
pnpm --filter @mythxengine/tools test

# Type check passes
pnpm tsgo --noEmit

# Build succeeds
pnpm build
```

### Mechanics Verified

- [ ] `roll_test` returns `OutcomeType` (critical_success/success/partial/failure/critical_failure)
- [ ] `roll_test` includes `suggestedMoves` array based on position
- [ ] `attack` returns graze damage on partial outcomes
- [ ] `push_roll` costs 2 stress, adds 1d6 bonus
- [ ] `resist_consequence` costs 1-3 stress based on severity
- [ ] `flashback` costs 2 stress
- [ ] `recover_stress` works for short/long rest
- [ ] Clocks auto-tick on partial/failure when `autoTickClockIds` provided

### Types Complete

- [ ] `OutcomeType` enum exported from `@mythxengine/types`
- [ ] `Position` and `EffectLevel` types defined
- [ ] `GMMove` type with all move variants
- [ ] `StressTracker` integrated into Character
- [ ] All tools have proper input/output schemas

### Icons Working

- [ ] Zero emoji placeholders in any component
- [ ] ConditionBadge uses proper icons
- [ ] ThemeSelector uses proper icons
- [ ] Icon fallback chain works (pixelarticons → lucide → fallback)
- [ ] Storybook icon gallery renders

### Backwards Compatibility

- [ ] Existing `success: boolean` field still works
- [ ] Old sessions load without errors
- [ ] Migration path tested for legacy data

---

## Outputs

### For M1 (Core Experience)

- ✅ Engine mechanics ready for agent integration
- ✅ Stress tools available for AI party members
- ✅ Outcome system ready for UI components
- ✅ Types for all game components

### For M2 (Multiplayer)

- ✅ Position/Effect ready for GM controls
- ✅ Stress mechanics ready for multi-player
- ✅ Icons for all UI states

### For M3 (Desktop)

- ✅ Stable API for standalone app
- ✅ No breaking changes needed

---

## Risk Mitigation

| Risk                           | Probability | Impact | Mitigation                                     |
| ------------------------------ | ----------- | ------ | ---------------------------------------------- |
| Engine overhaul takes 3+ weeks | MEDIUM      | HIGH   | Break into sub-phases, ship incrementally      |
| Backwards compatibility breaks | LOW         | HIGH   | Maintain `success` boolean, extensive testing  |
| Icon coverage incomplete       | LOW         | MEDIUM | Fallback chain handles missing icons           |
| Type errors cascade to apps    | MEDIUM      | MEDIUM | Fix at source (packages/types), not downstream |

---

## Verification Checklist

Before marking M0 complete, verify:

### Engine Verification

```bash
# 1. Run full test suite
pnpm test

# 2. Type check entire monorepo
pnpm tsgo --noEmit

# 3. Build all packages
pnpm build

# 4. Manually test in MCP client
node packages/mcp-server/dist/index.js

# Test roll_test with position/effect
{
  "sessionId": "test",
  "characterId": "char1",
  "expression": "1d20+5",
  "difficulty": 15,
  "position": "desperate",
  "effectLevel": "great"
}

# Verify response includes:
# - outcome: "partial" | "success" | etc
# - suggestedMoves: ["inflict_harm", ...]
```

### UI Verification

```bash
# 1. Start web app
pnpm --filter @mythxengine/web dev

# 2. Navigate to /world/[worldId]/session/[sessionId]

# 3. Verify components render:
# - OutcomeBadge shows proper variant
# - PositionSelector works
# - StressBar displays correctly
# - All icons appear (no emojis)
```

### Migration Verification

```bash
# 1. Load old session without stress field
# 2. Verify no errors
# 3. Add stress via upgrade_inventory or direct update
# 4. Verify stress displays correctly
```

---

## Handoff to M1

Once M0 is complete, notify M1 team:

**Ready to Start**:

- M1 Phase 1 (Agent Stage Control) - can begin immediately
- M1 Phase 3 (Image Integration) - can begin immediately
- M1 Phase 6 (Inventory UI) - can begin immediately

**Still Blocked**:

- M1 Phase 2 (Multi-Player Interrupts) - needs Phase 1 agent work first

**Deliverables**:

- [ ] Engine test suite passing
- [ ] Type definitions published to `@mythxengine/types`
- [ ] Icon system complete
- [ ] Migration guide for legacy sessions
- [ ] API documentation updated

---

## Team Communication

### Daily Standup Format

```markdown
**Yesterday**: Completed engine outcome resolution
**Today**: Adding GM move suggestions to roll_test
**Blockers**: None
**Risks**: Margin threshold tuning may need playtesting
```

### Definition of Done

A phase is **done** when:

1. All tests pass
2. Code reviewed and merged
3. Documentation updated
4. No known critical bugs
5. Handoff checklist complete

---

**Next**: [Phase 1: Engine Overhaul](./phase-1-engine-overhaul.md)
