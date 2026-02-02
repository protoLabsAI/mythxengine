# Three-Tier Outcome System

Replace binary success/failure with five outcome levels that enable richer narrative results.

## Overview

The current engine uses binary `success: boolean`. This limits narrative options - you either succeed or fail. The three-tier system adds **partial success**, enabling "yes, but..." results that create more interesting fiction.

## Outcome Types

```typescript
type OutcomeType =
  | "critical_success"  // Exceptional result, bonus effects
  | "success"           // Full success, intended effect
  | "partial"           // Success with complication (NEW)
  | "failure"           // Failed, consequence follows
  | "critical_failure"; // Catastrophic failure
```

### Outcome Interpretation

| Outcome | Narrative Meaning | Mechanical Effect |
|---------|-------------------|-------------------|
| Critical Success | "Yes, and..." | Full effect + bonus |
| Success | "Yes" | Full intended effect |
| Partial | "Yes, but..." | Reduced effect OR complication |
| Failure | "No, and..." | No effect + consequence |
| Critical Failure | "No, and catastrophically..." | No effect + severe consequence |

## Position & Effect

Before rolling, GM sets the **position** (risk level) and **effect** (impact level):

### Position (Risk)

| Position | Description | On Partial/Failure |
|----------|-------------|-------------------|
| Controlled | Safe approach, fallback ready | Minor consequence |
| Risky | Standard stakes | Moderate consequence |
| Desperate | High danger, no safety net | Severe consequence |

### Effect Level (Impact)

| Effect | Description | On Success |
|--------|-------------|------------|
| Limited | Minimal impact | Partial progress |
| Standard | Normal impact | Expected result |
| Great | Significant impact | Exceptional result |

## Implementation

### Type Definitions

**File**: `packages/types/src/game/outcome.ts`

```typescript
export type OutcomeType =
  | "critical_success"
  | "success"
  | "partial"
  | "failure"
  | "critical_failure";

export type Position = "controlled" | "risky" | "desperate";
export type EffectLevel = "limited" | "standard" | "great";
```

### Outcome Thresholds

**File**: `packages/types/src/rules/mechanics.ts`

```typescript
export interface OutcomeThresholds {
  criticalSuccess: number;  // margin >= 10 (default)
  success: number;          // margin >= 0 (default)
  partial: number;          // margin >= -4 (default)
  // below partial = failure
  // critical rolls override
}

export const BASE_OUTCOME_THRESHOLDS: OutcomeThresholds = {
  criticalSuccess: 10,
  success: 0,
  partial: -4,
};
```

### Determination Function

**File**: `packages/engine/src/resolution/outcome.ts`

```typescript
export function determineOutcome(
  margin: number,
  natural: number,
  thresholds: OutcomeThresholds,
  criticalRolls: { success: number[]; failure: number[] }
): OutcomeType {
  // Critical rolls take precedence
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
```

### Helper Functions

```typescript
export function isSuccessful(outcome: OutcomeType): boolean {
  return outcome === "critical_success" || outcome === "success";
}

export function isPartialOrWorse(outcome: OutcomeType): boolean {
  return !isSuccessful(outcome);
}

export function outcomeAllowsEffect(outcome: OutcomeType): boolean {
  return outcome !== "failure" && outcome !== "critical_failure";
}
```

## TestResult Extension

**File**: `packages/types/src/game/dice.ts`

```typescript
export interface TestResult {
  // Existing fields (all kept)
  skill: string;
  ability: AbilityName;
  abilityMod: number;
  skillBonus: number;
  otherMods: number;
  totalMod: number;
  difficulty: number;
  roll: DiceResult;
  success: boolean;        // KEPT for backwards compat
  margin: number;
  critical: boolean;
  advantageState: RollAdvantageState;

  // NEW fields
  outcome: OutcomeType;     // Primary result
  position?: Position;      // For consequence framing
  effectLevel?: EffectLevel; // For success interpretation
}
```

## AttackResult Extension

**File**: `packages/types/src/game/combat.ts`

```typescript
export interface AttackResult {
  // Existing fields (all kept)
  hit: boolean;             // KEPT for backwards compat
  roll: DiceResult;
  damage?: number;
  critical?: "hit" | "miss";
  defenderHpRemaining?: number;
  advantageState: RollAdvantageState;
  damageModification?: DamageModification;

  // NEW fields
  outcome: OutcomeType;     // Primary result
  grazeDamage?: number;     // For partial hits (50% damage)
}
```

## Backwards Compatibility

The `success` boolean is derived from `outcome`:

```typescript
// In resolveTest()
const outcome = determineOutcome(...);
const success = isSuccessful(outcome);

return {
  ...result,
  success,   // Existing consumers still work
  outcome,   // New consumers use this
};
```

## Partial Hit: Graze Damage

For attacks, partial success deals **graze damage** (50% of full):

```typescript
// In resolveAttack()
if (outcome === "partial") {
  const grazeDamage = Math.floor(damageResult.damage * 0.5);
  return {
    hit: false,  // Backwards compat: partial is not a "hit"
    outcome: "partial",
    grazeDamage,
    defenderHpRemaining: defender.hp.current - grazeDamage,
    // ...
  };
}
```

## Threshold Tuning

The default partial threshold of `-4` means ~20% of failures become partial:

| d20 Roll + Mod | vs DC 15 | Margin | Outcome |
|----------------|----------|--------|---------|
| 25+ | | +10 | Critical Success |
| 15-24 | | 0 to +9 | Success |
| 11-14 | | -4 to -1 | Partial |
| 1-10 | | -5 or worse | Failure |

World packs can customize thresholds:

```typescript
// In world pack rules
{
  mechanics: {
    outcomeThresholds: {
      criticalSuccess: 8,  // Easier crits
      partial: -6,         // Wider partial range
    }
  }
}
```

## Integration with Clocks

**Confirmed decision**: Partial success ticks threat clocks (like failure).

```typescript
// In tick_clock_on_outcome tool
if (isPartialOrWorse(outcome)) {
  await tickClock(threatClockId);
}
```

## Reference Files

| File | Purpose |
|------|---------|
| `packages/types/src/game/dice.ts` | TestResult interface to extend |
| `packages/types/src/game/combat.ts` | AttackResult interface to extend |
| `packages/types/src/rules/mechanics.ts` | MechanicsConfig to extend with thresholds |
| `packages/engine/src/resolution/test.ts` | resolveTest() to modify |
| `packages/engine/src/resolution/combat.ts` | resolveAttack() to modify |

## Notes

- Position and effectLevel are optional - defaults to "risky" and "standard"
- The AI GM interprets position/effect narratively, not mechanically
- Partial success creates opportunities for interesting complications
- Critical success/failure override margin-based calculation
