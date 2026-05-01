# Handoff: Engine Overhaul - FitD/PbtA Mechanics

**Date**: 2026-02-02
**Handoff Number**: 012

---

## Overview/Summary

Comprehensive modernization of the MythX RPG engine with Forged in the Dark (FitD) and Powered by the Apocalypse (PbtA) inspired mechanics. This adds three-tier outcomes, position/effect framing, stress mechanics, and GM move guidance while maintaining full backwards compatibility with existing code.

## Background/Context

The original engine had binary success/failure resolution. This overhaul introduces:

- **Five-tier outcomes**: critical_success, success, partial, failure, critical_failure
- **Position/Effect framing**: Risk levels (controlled/risky/desperate) and impact (limited/standard/great)
- **Stress system**: Universal currency for pushing rolls, resisting consequences, and flashbacks
- **GM Moves**: Structured consequences based on outcome and position

### Key Design Decisions

| Decision               | Choice          | Rationale                                   |
| ---------------------- | --------------- | ------------------------------------------- |
| Partial threshold      | margin -4 to -1 | ~20% of failures become partial             |
| Graze damage           | 50% of full     | Simple, meaningful damage on partial hits   |
| Keep `success` boolean | Yes             | Backwards compatibility                     |
| Stress max default     | 9               | Blades in the Dark standard                 |
| Push cost              | 2 stress        | Meaningful cost, 4-5 uses before trauma     |
| Flashback cost         | Fixed 2 stress  | Simpler than variable complexity-based      |
| Trauma                 | Narrative only  | Story hooks for GM, no mechanical penalties |
| Partial ticks clocks   | Yes             | FitD tension style                          |

## Current State

All phases complete:

- [x] Phase 0: Critical Fixes (armor value types)
- [x] Phase 1: Core Types (outcome, position, effect, GM moves)
- [x] Phase 2: Engine Resolution (determineOutcome, stress functions)
- [x] Phase 3: Tools Layer (stress tools, event emitters)
- [x] Phase 4: Tests (outcome tests, stress tests)

**Test Status**: 237 tests passing (107 engine, 130 tools)

## Technical Approach

### Backwards Compatibility Pattern

```typescript
// TestResult maintains both:
interface TestResult {
  success: boolean; // KEPT - derived from outcome
  outcome: OutcomeType; // NEW - primary field
}

// Derivation in code:
const success = isSuccessful(outcome); // outcome === "critical_success" || outcome === "success"
```

### Stress Mechanics Flow

```
Push Roll:      2 stress → +1d6 bonus (after failure/partial)
Resist:         1-3 stress (severity) → roll ability to reduce by 1
Flashback:      2 stress → retroactive preparation
Recovery:       Short rest = 2, Long rest = all
Trauma:         Triggered when stress exceeds max (narrative consequence)
```

### GM Moves Matrix

Position determines consequence severity on failure/partial:

- Controlled → minor (tick clock, lesser harm, complicate)
- Risky → moderate (harm, lose opportunity, worse position)
- Desperate → severe (severe harm, catastrophic, lose control)

## Key Files and Documentation

| File                                            | Purpose                                                              |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| `packages/types/src/game/outcome.ts`            | OutcomeType, Position, EffectLevel types                             |
| `packages/types/src/game/gm-moves.ts`           | GMMove type, GM_MOVE_MATRIX constant                                 |
| `packages/types/src/rules/mechanics.ts`         | CriticalsConfig, OutcomeThresholdsConfig, StressConfig               |
| `packages/engine/src/resolution/outcome.ts`     | determineOutcome(), helper functions                                 |
| `packages/engine/src/resolution/stress.ts`      | pushRoll(), resistConsequence(), recoverStress(), executeFlashback() |
| `packages/tools/src/stress/*.ts`                | Tool implementations (push_roll, resist_consequence, etc.)           |
| `packages/tools/src/dice/roll-test.ts`          | Updated with position, effectLevel, suggestedMoves                   |
| `packages/tools/src/combat/attack.ts`           | Updated with outcome, grazeDamage                                    |
| `packages/engine/src/__tests__/outcome.test.ts` | 25 tests for outcome system                                          |
| `packages/engine/src/__tests__/stress.test.ts`  | 24 tests for stress system                                           |

## Acceptance Criteria

- [x] Five-tier outcomes work in roll_test
- [x] Five-tier outcomes work in attack
- [x] Graze damage (50%) returned on partial hit
- [x] Position/effectLevel passed through resolution
- [x] GM moves suggested on failure/partial
- [x] Stress tools: push, resist, recover, flashback
- [x] Trauma triggered when stress exceeds max
- [x] All existing tests still pass
- [x] New outcome and stress tests pass
- [x] Backwards compatibility maintained (success boolean)

## Open Questions/Considerations

1. **Web App Integration**: The API spec was reviewed and tools updated to match, but web components haven't been tested with new mechanics
2. **Prompt Updates**: GM/Player prompts should be reviewed to incorporate position/effect guidance
3. **Clock Integration**: `outcomeShouldTickClock()` is implemented but clock tools not updated to auto-tick on partial/failure
4. **Trauma Effects**: Currently narrative-only; may want mechanical effects in future

## Next Steps

1. **Test web app integration** - Verify new tool outputs render correctly in UI
2. **Update prompts** - GM prompt should explain position/effect choices; player prompt should understand push/resist options
3. **Clock auto-tick** - Consider calling `tick_clock` automatically when `outcomeShouldTickClock(outcome)` returns true
4. **Documentation** - Update CLAUDE.md with new tool descriptions and mechanics overview
5. **MCP server integration** - Verify stress tools are properly exported and accessible

## Verification Commands

```bash
# Run engine tests
pnpm --filter @mythxengine/engine test

# Run tools tests
pnpm --filter @mythxengine/tools test

# Build core packages
pnpm --filter @mythxengine/types --filter @mythxengine/engine --filter @mythxengine/tools build

# Type check (note: apps/web has unrelated build issue)
pnpm tsgo --noEmit
```

## Related Documents

- Working plan: `velvety-yawning-seahorse.md` (local Claude plan file, not committed)
- API spec reviewed during Phase 3 (stress tools match expected interface)
