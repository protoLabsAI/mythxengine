# Reference Files

Key files to modify and consult during implementation.

## Types Package (`@mythxengine/types`)

### Core Game Types

| File                                   | Purpose                | Changes Needed                             |
| -------------------------------------- | ---------------------- | ------------------------------------------ |
| `packages/types/src/game/dice.ts`      | TestResult interface   | Add `outcome`, `position?`, `effectLevel?` |
| `packages/types/src/game/character.ts` | Character interface    | Add `stress?`, `trauma?`, `armorValue?`    |
| `packages/types/src/game/combat.ts`    | AttackResult interface | Add `outcome`, `grazeDamage?`              |
| `packages/types/src/game/index.ts`     | Re-exports             | Export new modules                         |

### New Type Files (Create)

| File                                  | Contents                                    |
| ------------------------------------- | ------------------------------------------- |
| `packages/types/src/game/outcome.ts`  | `OutcomeType`, `Position`, `EffectLevel`    |
| `packages/types/src/game/gm-moves.ts` | `GMMove`, `GMMoveContext`, `GM_MOVE_MATRIX` |

### Rules Types

| File                                    | Purpose         | Changes Needed                          |
| --------------------------------------- | --------------- | --------------------------------------- |
| `packages/types/src/rules/mechanics.ts` | MechanicsConfig | Add `OutcomeThresholds`, `StressConfig` |

## Engine Package (`@mythxengine/engine`)

### Resolution Modules

| File                                       | Purpose         | Changes Needed                              |
| ------------------------------------------ | --------------- | ------------------------------------------- |
| `packages/engine/src/resolution/test.ts`   | resolveTest()   | Use determineOutcome(), add position/effect |
| `packages/engine/src/resolution/combat.ts` | resolveAttack() | Add outcome, graze damage                   |
| `packages/engine/src/resolution/index.ts`  | Exports         | Export new modules                          |

### New Engine Files (Create)

| File                                        | Contents                                               |
| ------------------------------------------- | ------------------------------------------------------ |
| `packages/engine/src/resolution/outcome.ts` | `determineOutcome()`, `isSuccessful()`, `getGMMoves()` |
| `packages/engine/src/resolution/stress.ts`  | `pushRoll()`, `resistConsequence()`, `recoverStress()` |

### Rules Context

| File                                   | Purpose       | Changes Needed               |
| -------------------------------------- | ------------- | ---------------------------- |
| `packages/engine/src/rules/context.ts` | Rules helpers | Add `getOutcomeThresholds()` |

### Tests

| File                                               | Purpose                             |
| -------------------------------------------------- | ----------------------------------- |
| `packages/engine/src/__tests__/resolution.test.ts` | Existing tests (reference patterns) |
| `packages/engine/src/__tests__/outcome.test.ts`    | NEW: Outcome determination tests    |
| `packages/engine/src/__tests__/stress.test.ts`     | NEW: Stress mechanics tests         |

## Tools Package (`@mythxengine/tools`)

### Existing Tools to Modify

| File                                   | Purpose        | Changes Needed                            |
| -------------------------------------- | -------------- | ----------------------------------------- |
| `packages/tools/src/dice/roll-test.ts` | roll_test tool | Add position, effectLevel, return outcome |
| `packages/tools/src/combat/attack.ts`  | attack tool    | Return outcome, handle graze              |

### New Tool Directory (Create)

```
packages/tools/src/stress/
├── index.ts
├── push-roll.ts
├── resist-consequence.ts
├── recover-stress.ts
└── flashback.ts
```

### Event System

| File                                    | Purpose     | Changes Needed           |
| --------------------------------------- | ----------- | ------------------------ |
| `packages/tools/src/events/channels.ts` | Event types | Add STRESS_CHANGED, etc. |

### Tool Index

| File                          | Purpose      | Changes Needed      |
| ----------------------------- | ------------ | ------------------- |
| `packages/tools/src/index.ts` | Main exports | Export stress tools |

## Phase 0 Critical Fixes

### Armor Value Fix

| File                                       | Line    | Issue                                           |
| ------------------------------------------ | ------- | ----------------------------------------------- |
| `packages/types/src/game/character.ts`     | ~64-71  | Add `armorValue?: number` to CharacterEquipment |
| `packages/engine/src/resolution/combat.ts` | 167-178 | Update getArmorValue() to prefer explicit field |

### ESLint Fixes (prefix with `_`)

| File                                                            | Line   | Variable                |
| --------------------------------------------------------------- | ------ | ----------------------- |
| `apps/web/src/components/game/CharacterCard.tsx`                | 49, 52 | `id`, `hpPercent`       |
| `apps/web/src/components/game/ClockDisplay.tsx`                 | 136    | `isEmpty`               |
| `apps/web/src/components/game/TimeTracker.tsx`                  | 75     | `formatted`             |
| `apps/web/src/components/interrupts/forms/CombatActionForm.tsx` | 54     | `icons`                 |
| `apps/web/src/components/interrupts/forms/FreeTextForm.tsx`     | 15     | `interrupt`             |
| `apps/web/src/components/interrupts/forms/PlayerActionForm.tsx` | 29     | `interrupt`             |
| `apps/web/src/components/views/GMView.tsx`                      | 40     | `sessionId`             |
| `apps/web/src/components/views/PlayerView.tsx`                  | 3, 119 | `useState`, `sessionId` |
| `apps/web/src/components/views/SharedView.tsx`                  | 46     | `sessionId`             |
| `apps/web/src/components/views/ViewRouter.tsx`                  | 22     | `error`                 |
| `apps/web/src/contexts/InterruptContext.tsx`                    | 128    | `isConnected`           |

## Key Type Definitions to Reference

### From `packages/types/src/game/dice.ts`

```typescript
// Current TestResult (to extend)
export interface TestResult {
  skill: string;
  ability: AbilityName;
  abilityMod: number;
  skillBonus: number;
  otherMods: number;
  totalMod: number;
  difficulty: number;
  roll: DiceResult;
  success: boolean;
  margin: number;
  critical: boolean;
  advantageState: RollAdvantageState;
}
```

### From `packages/types/src/game/character.ts`

```typescript
// Current CharacterEquipment (to extend)
export interface CharacterEquipment {
  weapons: string[];
  armor: string | null;
  gear: string[];
  // ADD: armorValue?: number;
}

// Current Character (to extend)
export interface Character {
  id: string;
  name: string;
  archetypeId: string;
  abilities: Abilities;
  hp: { current: number; max: number };
  skills: Skill[];
  specialAbilities: SpecialAbility[];
  equipment: CharacterEquipment;
  conditions: Condition[];
  flags: string[];
  personality: string[];
  background: string;
  psychology: CharacterPsychology;
  // ADD: stress?: StressTracker;
  // ADD: trauma?: string[];
}
```

### From `packages/types/src/rules/mechanics.ts`

```typescript
// Current MechanicsConfig (to extend)
export interface MechanicsConfig {
  defense?: Partial<DefenseConfig>;
  damage?: Partial<DamageConfig>;
  criticals?: Partial<CriticalsConfig>;
  rollUnder?: RollUnderConfig;
  advantage?: Partial<AdvantageConfig>;
  resistanceMultiplier?: number;
  vulnerabilityMultiplier?: number;
  // ADD: outcomeThresholds?: Partial<OutcomeThresholds>;
  // ADD: stressConfig?: Partial<StressConfig>;
}
```

## Quick Access Commands

```bash
# Navigate to types package
cd packages/types/src/game

# Navigate to engine resolution
cd packages/engine/src/resolution

# Navigate to tools
cd packages/tools/src

# Run engine tests
pnpm --filter @mythxengine/engine test

# Run specific test file
pnpm --filter @mythxengine/engine test src/__tests__/resolution.test.ts

# Type check everything
pnpm tsgo --noEmit

# Build all packages
pnpm build
```

## Import Patterns

### In Types Package

```typescript
// outcome.ts
import type { AbilityName } from "./abilities.js";

// gm-moves.ts
import type { OutcomeType, Position } from "./outcome.js";
```

### In Engine Package

```typescript
// outcome.ts
import type { OutcomeType, Position, GMMove } from "@mythxengine/types";
import { GM_MOVE_MATRIX } from "@mythxengine/types";

// stress.ts
import type { Character, RNG, AbilityName } from "@mythxengine/types";
import type { RulesContext } from "../rules/context.js";
import { rollDice } from "../dice/roller.js";
```

### In Tools Package

```typescript
// push-roll.ts
import { z } from "zod";
import { defineSharedTool } from "../helpers.js";
import { pushRoll } from "@mythxengine/engine";
import { EventTypes, emitStressChanged } from "../events/index.js";
import { createRNG } from "@mythxengine/engine";
```
