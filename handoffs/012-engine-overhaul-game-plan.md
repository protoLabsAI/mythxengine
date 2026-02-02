# Engine Overhaul: Consolidated Game Plan

**Date**: 2026-02-02
**Status**: Planning
**Scope**: Engine modernization + Audit fixes

---

## Executive Summary

This document consolidates two work streams:
1. **Forked Overhaul Plan**: Three-tier outcomes, Position/Effect, Stress mechanics (FitD/PbtA inspired)
2. **Audit Findings**: Critical issues, technical debt, and improvements identified in codebase review

The goal is a narrative-first game engine that maintains backwards compatibility while enabling richer storytelling mechanics.

---

## Current State Analysis

### What We Have (Strengths)
- ✅ Flexible `MechanicsConfig` system already supports customization
- ✅ Margin calculation exists (`total - difficulty`)
- ✅ Condition system with typed effects (14 effect types)
- ✅ Configurable criticals, defense, damage
- ✅ Pure engine functions, fully testable
- ✅ Seeded RNG for determinism

### What's Missing
- ❌ Binary success only (no partial success)
- ❌ No position/effect framing
- ❌ No stress/push mechanics
- ❌ No structured GM guidance on failures
- ❌ Armor parsing from string (fragile)
- ❌ Hard-coded D&D assumptions in some areas

---

## Implementation Phases

### Phase 0: Critical Fixes (Pre-Overhaul)
**Goal**: Fix blocking issues before adding new features

| Task | File | Change |
|------|------|--------|
| Add explicit armor field | `types/game/character.ts` | Add `armorValue?: number` to `CharacterEquipment` |
| Fix armor extraction | `engine/resolution/combat.ts` | Use explicit field, fallback to string parsing |
| Fix ESLint errors | Multiple files | Prefix unused vars with `_` |
| Add skill lookup validation | `engine/resolution/test.ts` | Warn/error on skill not found |

**Estimated Impact**: Low risk, high value

---

### Phase 1: Core Types (Overhaul Foundation)

#### 1.1 Outcome Types
**File**: `packages/types/src/game/dice.ts`

```typescript
// NEW: Three-tier + critical outcomes
export type OutcomeType =
  | "critical_success"
  | "success"
  | "partial"
  | "failure"
  | "critical_failure";

// NEW: FitD Position (risk level)
export type Position = "controlled" | "risky" | "desperate";

// NEW: FitD Effect (impact level)
export type EffectLevel = "limited" | "standard" | "great";

// EXTEND existing TestResult
export interface TestResult {
  // ... existing fields (skill, ability, roll, margin, critical, etc.)

  // NEW fields
  outcome: OutcomeType;        // Replaces boolean `success` for consumers
  position?: Position;         // For consequence interpretation
  effectLevel?: EffectLevel;   // For success interpretation
}
```

**Backwards Compatibility**: Keep `success: boolean` for existing consumers, compute from outcome.

#### 1.2 Stress Tracking
**File**: `packages/types/src/game/character.ts`

```typescript
// NEW: Stress tracker
export interface StressTracker {
  current: number;
  max: number;  // Default: 9
}

// EXTEND Character
export interface Character {
  // ... existing fields

  // NEW (optional for backwards compat)
  stress?: StressTracker;
  trauma?: string[];  // Permanent consequences
}
```

#### 1.3 Combat Extensions
**File**: `packages/types/src/game/combat.ts`

```typescript
// EXTEND AttackResult
export interface AttackResult {
  // ... existing fields (hit, roll, damage, critical, etc.)

  // NEW
  outcome: OutcomeType;     // Three-tier hit classification
  grazeDamage?: number;     // For partial hits (50% damage)
}
```

#### 1.4 GM Moves (New File)
**File**: `packages/types/src/game/gm-moves.ts`

```typescript
export type GMMove =
  | "reveal_unwelcome_truth"
  | "show_signs_of_doom"
  | "offer_hard_bargain"
  | "tick_clock"
  | "separate_party"
  | "put_someone_in_spot"
  | "use_their_flaw"
  | "drain_resources"
  | "turn_move_against_them"
  | "inflict_harm";

export interface GMMoveContext {
  outcome: OutcomeType;
  position: Position;
  suggestedMoves: GMMove[];
  narrativeGuidance: string;
}

// Move suggestions by outcome + position
export const GM_MOVE_MATRIX: Record<Position, Record<OutcomeType, GMMove[]>> = {
  controlled: {
    critical_success: [],
    success: [],
    partial: ["drain_resources", "reveal_unwelcome_truth"],
    failure: ["show_signs_of_doom", "offer_hard_bargain"],
    critical_failure: ["tick_clock", "separate_party"],
  },
  risky: {
    critical_success: [],
    success: [],
    partial: ["inflict_harm", "drain_resources", "offer_hard_bargain"],
    failure: ["inflict_harm", "put_someone_in_spot", "tick_clock"],
    critical_failure: ["inflict_harm", "use_their_flaw", "separate_party"],
  },
  desperate: {
    critical_success: [],
    success: [],
    partial: ["inflict_harm", "tick_clock"],
    failure: ["inflict_harm", "use_their_flaw", "show_signs_of_doom"],
    critical_failure: ["inflict_harm", "turn_move_against_them", "tick_clock"],
  },
};
```

---

### Phase 2: Engine Resolution

#### 2.1 Outcome Determination (New Module)
**File**: `packages/engine/src/resolution/outcome.ts`

```typescript
import type { OutcomeType, Position, GMMove } from "@rpg-mcp/types";
import { GM_MOVE_MATRIX } from "@rpg-mcp/types";

export interface OutcomeThresholds {
  criticalSuccess: number;  // margin >= 10 (or nat 20)
  success: number;          // margin >= 0
  partial: number;          // margin >= -4
  // below partial = failure
  // nat 1 = critical failure
}

export const DEFAULT_THRESHOLDS: OutcomeThresholds = {
  criticalSuccess: 10,
  success: 0,
  partial: -4,
};

export function determineOutcome(
  margin: number,
  natural: number,
  thresholds: OutcomeThresholds,
  criticalRolls: { success: number[]; failure: number[] }
): OutcomeType {
  // Check critical rolls first
  if (criticalRolls.success.includes(natural)) {
    return "critical_success";
  }
  if (criticalRolls.failure.includes(natural)) {
    return "critical_failure";
  }

  // Margin-based determination
  if (margin >= thresholds.criticalSuccess) return "critical_success";
  if (margin >= thresholds.success) return "success";
  if (margin >= thresholds.partial) return "partial";
  return "failure";
}

export function getGMMoves(outcome: OutcomeType, position: Position): GMMove[] {
  return GM_MOVE_MATRIX[position]?.[outcome] ?? [];
}

export function isSuccessful(outcome: OutcomeType): boolean {
  return outcome === "critical_success" || outcome === "success";
}

export function isPartialOrWorse(outcome: OutcomeType): boolean {
  return outcome !== "critical_success" && outcome !== "success";
}
```

#### 2.2 Update Test Resolution
**File**: `packages/engine/src/resolution/test.ts`

```diff
+ import { determineOutcome, DEFAULT_THRESHOLDS, isSuccessful } from "./outcome.js";

  export function resolveTest(options: TestOptions): TestResult {
    // ... existing calculation code ...

    const margin = total - difficulty;

+   // Determine three-tier outcome
+   const outcome = determineOutcome(
+     margin,
+     roll.natural,
+     rules.rules.mechanics.outcomeThresholds ?? DEFAULT_THRESHOLDS,
+     { success: criticals.successOn, failure: criticals.failureOn }
+   );

-   const success = autoSucceeds || (!autoFails && total >= difficulty);
+   // Backwards compat: derive boolean from outcome
+   const success = isSuccessful(outcome);

    return {
      // ... existing fields ...
      success,
      margin,
+     outcome,
+     position: options.position,
+     effectLevel: options.effectLevel,
    };
  }
```

**Add to TestOptions**:
```typescript
export interface TestOptions {
  // ... existing fields ...

  /** Position for consequence framing (default: "risky") */
  position?: Position;
  /** Effect level for success interpretation (default: "standard") */
  effectLevel?: EffectLevel;
}
```

#### 2.3 Update Combat Resolution
**File**: `packages/engine/src/resolution/combat.ts`

```diff
+ import { determineOutcome, DEFAULT_THRESHOLDS, isSuccessful, isPartialOrWorse } from "./outcome.js";

  export function resolveAttack(options: AttackOptions): AttackResult {
    // ... existing calculation code ...

    const attackMargin = attackTotal - defenseTarget;

+   // Three-tier hit determination
+   const outcome = determineOutcome(
+     attackMargin,
+     attackRoll.natural,
+     rules.rules.mechanics.outcomeThresholds ?? DEFAULT_THRESHOLDS,
+     { success: criticals.successOn, failure: criticals.failureOn }
+   );

-   const hit = autoHit || (!autoMiss && attackTotal >= defenseTarget);
+   // Backwards compat
+   const hit = isSuccessful(outcome);

+   // Handle partial hit (graze)
+   if (outcome === "partial") {
+     const grazeDamage = Math.floor(damageResult.damage * 0.5);
+     return {
+       hit: false, // Backwards compat: partial is not a "hit"
+       outcome,
+       roll: { ...attackRoll, total: attackTotal },
+       grazeDamage,
+       defenderHpRemaining: defender.hp.current - grazeDamage,
+       advantageState,
+     };
+   }

    // ... rest of existing hit/miss logic ...

    return {
      hit,
+     outcome,
      roll: { ...attackRoll, total: attackTotal },
      // ... rest ...
    };
  }
```

#### 2.4 Stress Mechanics (New Module)
**File**: `packages/engine/src/resolution/stress.ts`

```typescript
import type { Character, RNG, AbilityName } from "@rpg-mcp/types";
import type { RulesContext } from "../rules/context.js";
import { rollDice } from "../dice/roller.js";

export interface PushResult {
  bonus: number;
  newStress: number;
  traumaTriggered: boolean;
}

export interface ResistResult {
  reduced: boolean;
  stressCost: number;
  newStress: number;
}

export interface RecoveryResult {
  recovered: number;
  newStress: number;
}

export interface StressConfig {
  maxStress: number;          // Default: 9
  pushCost: number;           // Default: 2
  pushBonus: string;          // Default: "1d6"
  resistCost: number;         // Default: 1-3 based on severity
  recoveryPerShortRest: number;  // Default: 2
  recoveryPerLongRest: "all" | number;  // Default: "all"
}

export const DEFAULT_STRESS_CONFIG: StressConfig = {
  maxStress: 9,
  pushCost: 2,
  pushBonus: "1d6",
  resistCost: 2,
  recoveryPerShortRest: 2,
  recoveryPerLongRest: "all",
};

export function pushRoll(options: {
  rng: RNG;
  currentStress: number;
  maxStress: number;
  config?: Partial<StressConfig>;
}): PushResult {
  const config = { ...DEFAULT_STRESS_CONFIG, ...options.config };
  const bonusRoll = rollDice(config.pushBonus, options.rng);
  const newStress = options.currentStress + config.pushCost;
  const traumaTriggered = newStress > options.maxStress;

  return {
    bonus: bonusRoll.total,
    newStress: Math.min(newStress, options.maxStress),
    traumaTriggered,
  };
}

export function resistConsequence(options: {
  character: Character;
  resistAbility: AbilityName;
  severity: "minor" | "moderate" | "severe";
  rng: RNG;
  rules: RulesContext;
}): ResistResult {
  const severityCost = { minor: 1, moderate: 2, severe: 3 };
  const stressCost = severityCost[options.severity];

  const currentStress = options.character.stress?.current ?? 0;
  const maxStress = options.character.stress?.max ?? 9;

  // Roll ability to potentially reduce cost
  const abilityMod = options.character.abilities[options.resistAbility];
  const rollResult = rollDice("d6", options.rng);
  const reduced = rollResult.total + abilityMod >= 5;

  const finalCost = reduced ? Math.max(1, stressCost - 1) : stressCost;
  const newStress = Math.min(currentStress + finalCost, maxStress);

  return {
    reduced,
    stressCost: finalCost,
    newStress,
  };
}

export function recoverStress(options: {
  character: Character;
  restType: "short" | "long";
  bonuses?: number;
  config?: Partial<StressConfig>;
}): RecoveryResult {
  const config = { ...DEFAULT_STRESS_CONFIG, ...options.config };
  const currentStress = options.character.stress?.current ?? 0;

  let recovery: number;
  if (options.restType === "long") {
    recovery = config.recoveryPerLongRest === "all"
      ? currentStress
      : config.recoveryPerLongRest;
  } else {
    recovery = config.recoveryPerShortRest;
  }

  recovery += options.bonuses ?? 0;
  const actualRecovered = Math.min(recovery, currentStress);

  return {
    recovered: actualRecovered,
    newStress: currentStress - actualRecovered,
  };
}
```

---

### Phase 3: Mechanics Configuration

#### 3.1 Extend MechanicsConfig
**File**: `packages/types/src/rules/mechanics.ts`

```typescript
// ADD to MechanicsConfig
export interface MechanicsConfig {
  // ... existing fields ...

  /** Outcome thresholds for three-tier resolution */
  outcomeThresholds?: Partial<OutcomeThresholds>;

  /** Stress mechanics configuration */
  stressConfig?: Partial<StressConfig>;
}

// ADD new interface
export interface OutcomeThresholds {
  /** Margin for critical success (default: 10) */
  criticalSuccess: number;
  /** Margin for success (default: 0) */
  success: number;
  /** Margin for partial success (default: -4) */
  partial: number;
}

// ADD defaults
export const BASE_OUTCOME_THRESHOLDS: OutcomeThresholds = {
  criticalSuccess: 10,
  success: 0,
  partial: -4,
};
```

---

### Phase 4: Tools Updates

#### 4.1 Update roll_test Tool
**File**: `packages/tools/src/dice/roll-test.ts`

```typescript
// Add to input schema
position: z.enum(["controlled", "risky", "desperate"]).optional()
  .describe("Risk level: controlled (safe), risky (standard), desperate (dangerous)"),
effectLevel: z.enum(["limited", "standard", "great"]).optional()
  .describe("Impact level: limited (minor), standard (normal), great (significant)"),

// Add to output
outcome: OutcomeTypeSchema,
suggestedMoves: z.array(GMMovesSchema).optional(),
consequenceGuidance: z.string().optional(),
```

#### 4.2 New Stress Tools
**File**: `packages/tools/src/stress/` (new directory)

| Tool | Purpose |
|------|---------|
| `push_roll` | Spend stress to add bonus dice after a roll |
| `resist_consequence` | Spend stress to reduce/avoid consequences |
| `recover_stress` | Recover stress during rest |
| `flashback` | Spend stress for retroactive preparation |

#### 4.3 Update Clock Tools
**File**: `packages/tools/src/clocks/tick-clock-on-outcome.ts`

```typescript
// New tool: tick_clock_on_outcome
// - Tick threat clock on failure/partial
// - Tick progress clock on success
// - Integrates outcome with existing clock system
```

---

### Phase 5: Migration & Compatibility

#### 5.1 Character Migration
**Default Values for Existing Characters**:
```typescript
stress: { current: 0, max: 9 }
trauma: []
```

Apply via:
1. Session load hook adds defaults if missing
2. No breaking changes to existing sessions

#### 5.2 API Compatibility

| Field | Backwards Compat |
|-------|------------------|
| `TestResult.success` | ✅ Kept, derived from `outcome` |
| `AttackResult.hit` | ✅ Kept, derived from `outcome` |
| `Character.stress` | ✅ Optional field |
| `position`, `effectLevel` | ✅ Optional params |

---

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Partial threshold | margin -4 to -1 | ~20% of failures become partial |
| Graze damage | 50% of full | Simple, meaningful |
| Default position | "risky" | Standard stakes |
| Default effect | "standard" | Normal impact |
| Stress max | 9 | Blades default, fits 3-box tracks |
| Keep `success` boolean | Yes | Backwards compat for existing code |

---

## Verification Plan

### Unit Tests
```bash
pnpm --filter @rpg-mcp/engine test
```
- `determineOutcome()` with various margins and naturals
- `pushRoll()` stress mechanics and trauma trigger
- `resistConsequence()` rolls and cost reduction
- Graze damage calculation
- GM move suggestions

### Integration Tests
```bash
pnpm --filter @rpg-mcp/tools test
```
- `roll_test` with position/effect returns correct outcome
- `push_roll` updates character stress
- `attack` returns graze on partial

### Manual Testing
1. Create session, create character with stress tracker
2. Roll test with position: "desperate" - verify GM moves on failure
3. Push a failed roll - verify stress increase and bonus
4. Take damage, resist - verify stress cost
5. Rest - verify stress recovery

---

## Dependency Order

```
Phase 0 (fixes)           ← Can ship independently
    ↓
Phase 1 (types)           ← Foundation for all following
    ↓
Phase 2 (engine)          ← Core resolution changes
    ↓
Phase 3 (mechanics cfg)   ← Configuration integration
    ↓
Phase 4 (tools)           ← User-facing tools
    ↓
Phase 5 (migration)       ← Cleanup and docs
```

---

## Risk Assessment

| Risk | Mitigation |
|------|------------|
| Breaking existing sessions | Keep `success` boolean, add `outcome` alongside |
| Tool compatibility | New fields are optional, tools check for them |
| Agent prompt changes | Update GM prompts to use outcome + position |
| Performance | Outcome calculation is O(1), no impact |

---

## Open Questions

1. **Should partial success affect clock ticking by default?**
   - Option A: Only failure ticks threat clocks
   - Option B: Partial also ticks (chosen in forked plan)

2. **Flashback cost - fixed or variable?**
   - Option A: Fixed 1-2 stress
   - Option B: Scale by flashback scope (chosen in forked plan)

3. **Trauma effects - mechanical or narrative?**
   - Option A: Pure narrative (GM decides)
   - Option B: Mechanical penalties (conditions applied)

---

## Next Steps

1. [ ] Review and approve this plan
2. [ ] Create Phase 0 PR (critical fixes)
3. [ ] Create Phase 1 PR (types)
4. [ ] Continue with remaining phases

---

## Files Changed Summary

### New Files
- `packages/types/src/game/gm-moves.ts`
- `packages/engine/src/resolution/outcome.ts`
- `packages/engine/src/resolution/stress.ts`
- `packages/tools/src/stress/*.ts` (4 tools)

### Modified Files
- `packages/types/src/game/dice.ts` (add OutcomeType, Position, EffectLevel)
- `packages/types/src/game/character.ts` (add stress, trauma)
- `packages/types/src/game/combat.ts` (add outcome, grazeDamage)
- `packages/types/src/rules/mechanics.ts` (add outcomeThresholds, stressConfig)
- `packages/engine/src/resolution/test.ts` (outcome calculation)
- `packages/engine/src/resolution/combat.ts` (outcome, graze)
- `packages/tools/src/dice/roll-test.ts` (position, effect)
- `packages/tools/src/combat/attack.ts` (outcome)
- Various ESLint fixes (Phase 0)
