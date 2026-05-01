# Engine Overhaul: Three-Tier Resolution + FitD Mechanics

Modernize MythX RPG engine with narrative-first mechanics inspired by Forged in the Dark and Powered by the Apocalypse.

## Status: Ready for Implementation

Plan approved. Phase 0 (critical fixes) can begin immediately.

## Quick Links

| Document                                        | Description                                     |
| ----------------------------------------------- | ----------------------------------------------- |
| [Three-Tier Outcomes](./three-tier-outcomes.md) | Outcome system replacing binary success/failure |
| [Stress Mechanics](./stress-mechanics.md)       | Push rolls, resist consequences, recovery       |
| [GM Moves](./gm-moves.md)                       | Structured guidance for AI GM on failures       |
| [Reference Files](./reference-files.md)         | Key files to modify and reference               |

## Source References

### Blades in the Dark (FitD)

**Best for:** Position/Effect, Stress, Clocks, Flashbacks

Key concepts:

- Three positions: Controlled (safe), Risky (standard), Desperate (dangerous)
- Three effects: Limited (minor), Standard (normal), Great (significant)
- Stress as universal currency for pushing and resisting
- Clocks as progress/threat trackers

### Powered by the Apocalypse (PbtA)

**Best for:** Partial success, GM moves on failure

Key concepts:

- Three outcomes: 10+ success, 7-9 partial, 6- failure
- GM makes a "move" on failure
- Fiction-first resolution

## Current State Analysis

**Has:**

- Flexible `MechanicsConfig` supporting customization
- Margin calculation (`total - difficulty`)
- Condition system with 14 typed effects
- Configurable criticals, defense, damage
- Pure engine functions, fully testable
- Seeded Mulberry32 RNG for determinism

**Missing:**

- Partial success (only binary success/failure)
- Position/Effect framing
- Stress/Push mechanics
- Structured GM guidance on failures
- Explicit armor field (currently parsed from string)

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Tool Layer                               │
│  roll_test(position?, effectLevel?) → outcome + suggestedMoves  │
│  push_roll, resist_consequence, recover_stress, flashback       │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                       Engine Layer                              │
│  resolveTest() → TestResult { outcome, success (compat) }       │
│  resolveAttack() → AttackResult { outcome, grazeDamage? }       │
│  pushRoll(), resistConsequence(), recoverStress()               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        Types Layer                              │
│  OutcomeType, Position, EffectLevel                             │
│  StressTracker, GMMove, OutcomeThresholds                       │
└─────────────────────────────────────────────────────────────────┘
```

## Key Patterns Summary

### 1. Outcome Determination

```typescript
// Margin-based with critical override
if (criticalRolls.success.includes(natural)) return "critical_success";
if (margin >= 10) return "critical_success";
if (margin >= 0) return "success";
if (margin >= -4) return "partial";
if (criticalRolls.failure.includes(natural)) return "critical_failure";
return "failure";
```

### 2. Backwards Compatibility

```typescript
// Keep success boolean, derive from outcome
interface TestResult {
  success: boolean; // KEPT for existing consumers
  outcome: OutcomeType; // NEW primary field
}
success = outcome === "critical_success" || outcome === "success";
```

### 3. GM Move Selection

```typescript
// Position + Outcome → Suggested moves
const moves = GM_MOVE_MATRIX[position][outcome];
// desperate + failure → ["inflict_harm", "use_their_flaw", "show_signs_of_doom"]
```

### 4. Stress as Currency

```typescript
// Push: spend stress for bonus
pushRoll({ cost: 2 }) → bonus 1d6

// Resist: spend stress to reduce consequence
resistConsequence({ severity: "moderate" }) → cost 1-2 stress

// Flashback: spend stress for retroactive prep
flashback({ cost: 2 }) → establish past action
```

## Design Decisions

| Decision               | Choice          | Rationale                       |
| ---------------------- | --------------- | ------------------------------- |
| Partial threshold      | margin -4 to -1 | ~20% of failures become partial |
| Graze damage           | 50% of full     | Simple, meaningful              |
| Keep `success` boolean | Yes             | Backwards compat                |
| Stress max default     | 9               | Blades standard                 |
| All new fields         | Optional        | Migration-safe                  |
| Partial ticks clocks   | Yes             | FitD tension style              |
| Flashback cost         | Fixed 2 stress  | Simpler than variable           |
| Trauma                 | Narrative only  | Story hooks, no penalties       |

## Implementation Phases

### Phase 0: Critical Fixes

- Add `armorValue?: number` to CharacterEquipment
- Update `getArmorValue()` to prefer explicit field
- Fix ESLint unused var errors

### Phase 1: Core Types

- New: `outcome.ts`, `gm-moves.ts`
- Extend: TestResult, AttackResult, Character, MechanicsConfig

### Phase 2: Engine Resolution

- New: `outcome.ts`, `stress.ts` modules
- Update: `test.ts`, `combat.ts` to use outcomes

### Phase 3: Tools Layer

- New: `stress/` directory with 4 tools
- Update: `roll-test.ts`, `attack.ts`

### Phase 4: Tests

- New test files for outcome and stress
- Backwards compat verification

## Next Steps (When Ready)

1. Start Phase 0: Fix armor parsing and ESLint errors
2. Create Phase 1 PR: Add all new types
3. Create Phase 2 PR: Engine resolution changes
4. Create Phase 3 PR: Tools layer updates
5. Create Phase 4 PR: Test coverage

## Verification Commands

```bash
# Type check
pnpm tsgo --noEmit

# Run engine tests
pnpm --filter @mythxengine/engine test

# Run tools tests
pnpm --filter @mythxengine/tools test

# Build all
pnpm build
```
