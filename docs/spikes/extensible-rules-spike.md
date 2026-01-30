# SPIKE: Extensible Rules System

## Overview

Investigate what's needed to allow world packs to extend or override base rules, enabling genre-specific mechanics like Mothership's panic system while keeping a generic base.

## Current State Analysis

### What's Hardcoded (Requires Code Changes)

| Component | Location | Current Value |
|-----------|----------|---------------|
| Ability Names | `types/game/abilities.ts` | `STR`, `AGI`, `WIT`, `CON` (interface keys) |
| Ability Range | `types/game/abilities.ts` | `-3` to `+3` |
| Difficulty Levels | `types/game/dice.ts` | `EASY=8`, `STANDARD=12`, `HARD=16`, `EXTREME=20` |
| Defense Formula | `engine/resolution/combat.ts:211` | `10 + defender.AGI` |
| Damage Formula | `engine/resolution/damage.ts` | `weapon_die + ability_mod - armor` |
| Critical Rules | `engine/resolution/test.ts:184-186` | Natural 20 always succeeds, Natural 1 always fails |
| Resistance/Vuln | `engine/resolution/combat.ts:109-110` | `0.5x` / `2x` multipliers |

### What's Already Extensible

| Component | Mechanism |
|-----------|-----------|
| Conditions | World pack `conditions` array with flexible `effects` |
| Effect Types | Union type with 14 effect types |
| Damage Types | String-based (any value) |
| Advantage Sources | String array (any sources) |
| Skills | Array of `{name, ability, bonus}` |
| Items/Weapons | Full customization via world pack |

### Key Insight: Effects Are the Extension Point

The `Effect` union type is already designed for extensibility:

```typescript
export type Effect =
  | { type: "MODIFY_ABILITY"; ability: AbilityName; amount: number }
  | { type: "GRANT_ADVANTAGE"; scope: AdvantageScope; skills?: string[] }
  | { type: "RESISTANCE"; damageType: string; multiplier?: number }
  // ... 11 more types
```

The engine processes these in `test.ts` and `combat.ts` via type switches.

---

## Proposed Solution: Rules Configuration Layer

### Design Goals

1. **Keep base rules as default** - Zero-config for simple worlds
2. **Allow world packs to override** - Genre-specific mechanics
3. **Type-safe extensibility** - Catch errors at build time
4. **Backward compatible** - Existing worlds keep working

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      World Pack                              │
│  ┌───────────────────────────────────────────────────────┐  │
│  │  rules: {                                             │  │
│  │    abilities?: AbilityConfig[]                        │  │
│  │    difficulties?: DifficultyConfig[]                  │  │
│  │    mechanics?: MechanicsConfig                        │  │
│  │    customTests?: CustomTestConfig[]                   │  │
│  │  }                                                    │  │
│  └───────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                    Rules Resolver                            │
│  mergeRules(baseRules, worldPack.rules) → EffectiveRules    │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────┐
│                       Engine                                 │
│  Uses EffectiveRules instead of hardcoded values            │
└─────────────────────────────────────────────────────────────┘
```

---

## Schema Design

### 1. Ability Configuration

```typescript
// packages/types/src/rules/abilities.ts

export interface AbilityDefinition {
  id: string;           // "STR", "STRESS", "SANITY"
  name: string;         // "Strength", "Stress", "Sanity"
  description: string;  // "Physical power..."
  minValue: number;     // -3 or 0 or whatever
  maxValue: number;     // +3 or 100 or whatever
  defaultValue: number; // Starting value

  // How this ability is used
  usage: {
    attack?: boolean;    // Can be used for attacks
    defense?: boolean;   // Used in defense calculation
    damage?: boolean;    // Adds to damage
    hp?: boolean;        // Contributes to HP
  };
}

export interface AbilitiesConfig {
  /** Replace all base abilities */
  replace?: AbilityDefinition[];

  /** Add to base abilities */
  add?: AbilityDefinition[];

  /** Override specific base abilities */
  override?: Partial<Record<string, Partial<AbilityDefinition>>>;
}
```

**Example - Mothership-style:**
```json
{
  "abilities": {
    "replace": [
      { "id": "STR", "name": "Strength", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
      { "id": "SPD", "name": "Speed", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
      { "id": "INT", "name": "Intellect", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
      { "id": "CMB", "name": "Combat", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
      { "id": "SAN", "name": "Sanity", "minValue": 0, "maxValue": 100, "defaultValue": 30 },
      { "id": "STRESS", "name": "Stress", "minValue": 0, "maxValue": 20, "defaultValue": 2 }
    ]
  }
}
```

### 2. Difficulty Configuration

```typescript
export interface DifficultyLevel {
  id: string;       // "EASY", "STANDARD", "HARD", "EXTREME"
  name: string;     // "Easy", "Standard", etc.
  target: number;   // 8, 12, 16, 20
}

export interface DifficultiesConfig {
  replace?: DifficultyLevel[];
  add?: DifficultyLevel[];
}
```

### 3. Mechanics Configuration

```typescript
export interface MechanicsConfig {
  /** Defense calculation formula */
  defense?: {
    base: number;              // Default: 10
    ability?: string;          // Default: "AGI"
    formula?: string;          // Advanced: "{base} + {AGI} + {armor}"
  };

  /** Damage calculation */
  damage?: {
    addAbility: boolean;       // Default: true
    subtractArmor: boolean;    // Default: true
    minimumDamage: number;     // Default: 0
  };

  /** Critical rules */
  criticals?: {
    successOn: number[];       // Default: [20]
    failureOn: number[];       // Default: [1]
    successMultiplier: number; // Default: 2
    autoSuccess: boolean;      // Default: true (nat 20 always succeeds)
    autoFailure: boolean;      // Default: true (nat 1 always fails)
  };

  /** Resistance/Vulnerability multipliers */
  resistanceMultiplier?: number;    // Default: 0.5
  vulnerabilityMultiplier?: number; // Default: 2.0
}
```

### 4. Custom Test Types (The Big One)

This enables things like panic rolls, sanity checks, etc.

```typescript
export interface CustomTestDefinition {
  id: string;              // "panic", "sanity_check"
  name: string;            // "Panic Check"
  description: string;     // "Roll when encountering horror"

  /** What triggers this test */
  triggers?: string[];     // ["witness_death", "see_monster", "critical_failure"]

  /** The roll mechanics */
  roll: {
    dice: string;          // "d20", "2d10", "d100"
    ability?: string;      // Which ability to add
    againstAbility?: string; // Roll under this ability (for d100 systems)
    difficulty?: number;   // Fixed difficulty
    difficultyFormula?: string; // "{STRESS} + 10"
  };

  /** Results by outcome */
  outcomes: {
    criticalSuccess?: CustomTestOutcome;
    success?: CustomTestOutcome;
    failure?: CustomTestOutcome;
    criticalFailure?: CustomTestOutcome;
  };
}

export interface CustomTestOutcome {
  description: string;
  effects?: Effect[];      // Reuse existing effect system!
  table?: {                // Roll on a table
    dice: string;
    entries: Array<{
      range: [number, number];
      description: string;
      effects?: Effect[];
    }>;
  };
}
```

**Example - Mothership Panic Check:**
```json
{
  "customTests": [{
    "id": "panic",
    "name": "Panic Check",
    "triggers": ["witness_death", "see_alien", "critical_failure"],
    "roll": {
      "dice": "2d10",
      "againstAbility": "SAN",
      "difficultyFormula": "{STRESS}"
    },
    "outcomes": {
      "success": {
        "description": "You keep it together",
        "effects": [{ "type": "MODIFY_ABILITY", "ability": "STRESS", "amount": 1 }]
      },
      "failure": {
        "description": "Roll on the Panic Table",
        "table": {
          "dice": "d20",
          "entries": [
            { "range": [1, 1], "description": "Laugh it off", "effects": [{ "type": "MODIFY_ABILITY", "ability": "STRESS", "amount": -1 }] },
            { "range": [2, 4], "description": "Freeze up", "effects": [{ "type": "ADD_CONDITION", "conditionId": "frozen" }] },
            { "range": [5, 8], "description": "Flight response", "effects": [{ "type": "NARRATIVE", "text": "Must flee from danger" }] }
          ]
        }
      }
    }
  }]
}
```

### 5. Full Rules Schema

```typescript
// packages/types/src/rules/index.ts

export interface WorldRulesConfig {
  /** Override ability definitions */
  abilities?: AbilitiesConfig;

  /** Override difficulty levels */
  difficulties?: DifficultiesConfig;

  /** Override core mechanics */
  mechanics?: MechanicsConfig;

  /** Add custom test types */
  customTests?: CustomTestDefinition[];

  /** Add custom effect types (advanced) */
  customEffects?: CustomEffectDefinition[];
}
```

---

## Implementation Plan

### Phase 1: Schema & Types (Low Risk)
**Effort: 1-2 days**

1. Create `packages/types/src/rules/` directory
2. Define all schema interfaces above
3. Add Zod validators
4. Add `rules?: WorldRulesConfig` to `WorldContentPack`
5. Create `mergeRules(base, override)` utility

**Files to create:**
- `packages/types/src/rules/abilities.ts`
- `packages/types/src/rules/difficulties.ts`
- `packages/types/src/rules/mechanics.ts`
- `packages/types/src/rules/custom-tests.ts`
- `packages/types/src/rules/index.ts`

### Phase 2: Engine Parameterization (Medium Risk)
**Effort: 2-3 days**

1. Create `RulesContext` that holds effective rules
2. Modify `resolveTest()` to accept `RulesContext`
3. Modify `resolveAttack()` to use configurable defense formula
4. Add `resolveCustomTest()` for custom test types
5. Update all engine functions to use rules context

**Files to modify:**
- `packages/engine/src/resolution/test.ts`
- `packages/engine/src/resolution/combat.ts`
- `packages/engine/src/resolution/damage.ts`

### Phase 3: MCP Integration (Medium Risk)
**Effort: 2 days**

1. Load rules from world pack when session starts
2. Pass rules context to all tool handlers
3. Add `roll_custom_test` tool
4. Update generation prompts to include rules context

**Files to modify:**
- `packages/mcp-server/src/tools/dice.ts`
- `packages/mcp-server/src/tools/combat.ts`
- `packages/mcp-server/src/state/session.ts`

### Phase 4: Generation Integration (Lower Priority)
**Effort: 2-3 days**

1. Update seed generation to allow rules definition
2. Communicate effective rules to LLM during generation
3. Validate generated content against rules schema

---

## Alternative Approaches Considered

### A: Plugin System
**Pros:** Most flexible, allows arbitrary code
**Cons:** Security concerns, complex to implement, harder to validate
**Verdict:** Overkill for rules; save for advanced extensibility

### B: Expression Language
**Pros:** Powerful formula support
**Cons:** Complexity, security (eval-like), learning curve
**Verdict:** Formulas are useful but should be simple template strings

### C: Just Conditions
**Pros:** Already working, minimal changes
**Cons:** Can't change core mechanics, abilities are still hardcoded
**Verdict:** Good for effects, insufficient for full rule changes

### D: Separate Rule Packs
**Pros:** Clean separation, reusable across worlds
**Cons:** Extra complexity, indirection
**Verdict:** Consider for v2 if rules become complex enough

---

## Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Breaking existing worlds | Rules are optional; defaults match current behavior |
| Type safety with dynamic abilities | Generate ability union types from config at build time |
| Formula injection | Whitelist allowed formula tokens, no eval |
| Complex interactions | Extensive testing with multiple rule sets |
| Generation drift | Include rules in all generation prompts |

---

## Success Criteria

1. **Mothership-style world** can be created with:
   - 6 abilities (STR, SPD, INT, CMB, SAN, STRESS)
   - d100 roll-under tests
   - Panic check custom test
   - Stress as a tracked resource

2. **Existing worlds unchanged** - Alpha Complex still works with no config

3. **Type safety maintained** - No `any` types, full validation

4. **Generation works** - LLM can create content that matches rules

---

## Recommended Next Steps

1. ~~**Validate with stakeholder** - Is this the right direction?~~
2. ~~**Prototype abilities config** - Just the ability override, see how it feels~~
3. **Test with Mothership** - Build a small test world pack
4. **Iterate on custom tests** - Most complex piece, needs refinement

---

## Phase 1 Completion Status ✅

**Completed: 2025-01-29**

### Files Created

**Types Package** (`packages/types/src/rules/`):
- `abilities.ts` - Ability configuration with resolve/validate functions
- `difficulties.ts` - Difficulty level configuration
- `mechanics.ts` - Core mechanics (defense, damage, criticals, roll-under)
- `custom-tests.ts` - Custom test definitions (panic rolls, etc.)
- `index.ts` - Main exports + `resolveRules()` + validation

**Worlds Package** (`packages/worlds/src/schema/`):
- `rules.ts` - Zod schemas for all rules types

**Tests**:
- `packages/types/src/__tests__/rules.test.ts` - 27 tests covering all functionality

### Changes to Existing Files

- `packages/types/src/index.ts` - Added rules export
- `packages/worlds/src/schema/index.ts` - Added rules export
- `packages/worlds/src/schema/world.ts` - Added optional `rules` property to WorldContentPackSchema

### Test Results

```
✓ src/__tests__/rules.test.ts (27 tests)
  - Abilities (6 tests)
  - Difficulties (3 tests)
  - Mechanics (3 tests)
  - Full Rules Resolution (7 tests)
  - Formula Parsing (5 tests)
```

---

## Phase 2 Completion Status ✅

**Completed: 2025-01-29**

### Files Created

**Engine Package** (`packages/engine/src/rules/`):
- `context.ts` - RulesContext interface and helper functions
- `custom-test.ts` - `resolveCustomTest()` for genre-specific tests (panic rolls, etc.)
- `index.ts` - Module exports

### Files Modified

**Engine Package** (`packages/engine/src/resolution/`):
- `test.ts` - Added optional `rules` parameter to `TestOptions`, uses `checkCriticalSuccess/Failure()` and `getTestDice()` from rules context
- `combat.ts` - Added optional `rules` parameter to `AttackOptions`, uses:
  - `calculateDefenseTarget()` instead of hardcoded `10 + AGI`
  - `checkCriticalSuccess/Failure()` for critical determination
  - `criticals.damageMultiplier` for critical damage
  - `getResistanceMultiplier/getVulnerabilityMultiplier()` for default multipliers
- `damage.ts` - Added optional `rules` parameter, respects `DamageConfig`:
  - `addAbility` - whether to add ability mod to damage
  - `subtractArmor` - whether to subtract armor
  - `minimumDamage` - floor for damage after all modifiers

**Types Package**:
- `game/abilities.ts` - Added index signature `[key: string]: number` to `Abilities` interface for compatibility with `Record<string, number>`

### Key Functions Added

```typescript
// packages/engine/src/rules/context.ts
export function getDefaultRulesContext(): RulesContext
export function createRulesContext(rulesConfig?: unknown): RulesContext
export function checkCriticalSuccess(ctx: RulesContext, natural: number): boolean
export function checkCriticalFailure(ctx: RulesContext, natural: number): boolean
export function calculateDefenseTarget(ctx: RulesContext, abilities: Record<string, number>): number
export function getDamageConfig(ctx: RulesContext): DamageConfig
export function getResistanceMultiplier(ctx: RulesContext): number
export function getVulnerabilityMultiplier(ctx: RulesContext): number
export function getTestDice(ctx: RulesContext): string
export function isRollUnder(ctx: RulesContext): boolean

// packages/engine/src/rules/custom-test.ts
export function resolveCustomTest(options: CustomTestOptions): CustomTestResult
export function findCustomTest(ctx: RulesContext, testId: string): CustomTestDefinition | undefined
export function findCustomTestsByTrigger(ctx: RulesContext, trigger: string): CustomTestDefinition[]
```

### Backwards Compatibility

All changes are fully backwards compatible:
- Rules context parameters are optional (default to base rules)
- Existing code without rules context works unchanged
- All 58 engine tests pass

---

## Phase 3 Completion Status ✅

**Completed: 2025-01-29**

### Files Created

**MCP Server** (`packages/mcp-server/src/state/`):
- `rules.ts` - Rules context loading helpers:
  - `getRulesForSession()` - loads rules from session's world pack
  - `getRulesForWorldPack()` - loads rules directly from a pack ID
  - `clearRulesCache()`, `invalidateRulesCache()` - cache management

### Files Modified

**Types Package**:
- `packages/types/src/session/index.ts` - Added `worldPackId?: string` to `SessionState`

**MCP Server Tools**:
- `packages/mcp-server/src/tools/dice.ts`:
  - Import `getRulesForSession` and `resolveCustomTest`, `findCustomTest`
  - `rollTestTool` now loads and passes rules context to `resolveTest()`
  - Added new `rollCustomTestTool` for genre-specific tests

- `packages/mcp-server/src/tools/combat.ts`:
  - Import `getRulesForSession`
  - `attackTool` now loads and passes rules context to `resolveAttack()`

### New MCP Tool

**`roll_custom_test`** - Perform custom tests defined in world pack rules:
- Input: `sessionId`, `characterId`, `testId`, optional `modifiers`
- Looks up custom test definition from world pack rules
- Resolves test including any outcome tables
- Returns: roll details, success/failure, outcome description, table rolls, effects to apply

### Integration Flow

```
Tool Call (roll_test, attack, roll_custom_test)
  ↓
Load Session
  ↓
Check session.worldPackId
  ↓
IF set: Load WorldPack, extract rules, create RulesContext (cached)
ELSE:   Use default RulesContext
  ↓
Pass RulesContext to engine function
  ↓
Engine applies custom rules (criticals, defense, damage, etc.)
```

---

### Usage Example

World packs can now include optional rules configuration:

```typescript
const worldPack: WorldContentPack = {
  meta: { /* ... */ },
  archetypes: { /* ... */ },
  // ... other content ...

  // NEW: Optional rules configuration
  rules: {
    abilities: {
      add: [{
        id: "STRESS",
        name: "Stress",
        description: "Mental strain",
        minValue: 0,
        maxValue: 20,
        defaultValue: 2,
      }]
    },
    mechanics: {
      criticals: { successOn: [19, 20] }
    },
    customTests: {
      tests: [{
        id: "panic",
        name: "Panic Check",
        triggers: ["witness_death"],
        roll: { dice: "d100", underAbility: "SAN" },
        outcomes: {
          success: { description: "You keep it together" },
          failure: { description: "Roll on panic table" }
        }
      }]
    }
  }
};

// Resolve rules with defaults
const rules = resolveRules(worldPack.rules);
console.log(rules.abilities); // Base 4 + STRESS
console.log(rules.mechanics.criticals.successOn); // [19, 20]
```

---

## Appendix: Example World Pack with Custom Rules

```json
{
  "meta": {
    "id": "deep-space-horror",
    "name": "Deep Space Horror",
    "tagline": "In space, no one can hear you fail your panic check"
  },

  "rules": {
    "abilities": {
      "replace": [
        { "id": "STR", "name": "Strength", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
        { "id": "SPD", "name": "Speed", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
        { "id": "INT", "name": "Intellect", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
        { "id": "CMB", "name": "Combat", "minValue": 10, "maxValue": 80, "defaultValue": 30 },
        { "id": "SAN", "name": "Sanity", "minValue": 0, "maxValue": 100, "defaultValue": 30 },
        { "id": "FEAR", "name": "Fear", "minValue": 0, "maxValue": 100, "defaultValue": 10 },
        { "id": "STRESS", "name": "Stress", "minValue": 0, "maxValue": 20, "defaultValue": 2 }
      ]
    },

    "mechanics": {
      "defense": { "base": 0, "ability": "SPD" },
      "criticals": {
        "successOn": [1, 2, 3, 4, 5],
        "failureOn": [96, 97, 98, 99, 100],
        "autoSuccess": false,
        "autoFailure": false
      }
    },

    "customTests": [
      {
        "id": "panic",
        "name": "Panic Check",
        "triggers": ["witness_death", "see_creature", "critical_failure", "stress_max"],
        "roll": {
          "dice": "d100",
          "againstAbility": "SAN",
          "difficultyFormula": "2 * {STRESS}"
        },
        "outcomes": {
          "success": {
            "description": "Hold it together",
            "effects": [
              { "type": "MODIFY_ABILITY", "ability": "STRESS", "amount": 1 }
            ]
          },
          "failure": {
            "description": "Roll on Panic Table",
            "table": {
              "dice": "d20",
              "addAbility": "STRESS",
              "entries": [
                { "range": [1, 5], "description": "Nervous laugh", "effects": [{ "type": "MODIFY_ABILITY", "ability": "STRESS", "amount": -1 }] },
                { "range": [6, 10], "description": "Freeze", "effects": [{ "type": "ADD_CONDITION", "conditionId": "frozen" }] },
                { "range": [11, 15], "description": "Flee", "effects": [{ "type": "NARRATIVE", "text": "Must run from threat" }] },
                { "range": [16, 20], "description": "Fight", "effects": [{ "type": "GRANT_ADVANTAGE", "scope": "attacks" }] },
                { "range": [21, 25], "description": "Catatonic", "effects": [{ "type": "ADD_CONDITION", "conditionId": "catatonic" }] },
                { "range": [26, 30], "description": "Heart attack", "effects": [{ "type": "DEAL_DAMAGE", "targetId": "self", "amount": "2d10", "damageType": "stress" }] }
              ]
            }
          }
        }
      },
      {
        "id": "sanity_check",
        "name": "Sanity Check",
        "triggers": ["eldritch_knowledge", "witness_impossible"],
        "roll": {
          "dice": "d100",
          "againstAbility": "SAN"
        },
        "outcomes": {
          "failure": {
            "description": "Lose sanity",
            "effects": [
              { "type": "MODIFY_ABILITY", "ability": "SAN", "amount": -10 }
            ]
          }
        }
      }
    ]
  },

  "conditions": {
    "frozen": {
      "id": "frozen",
      "name": "Frozen in Fear",
      "description": "Cannot move or take actions",
      "duration": 1,
      "effects": [
        { "type": "GRANT_DISADVANTAGE", "scope": "all" }
      ]
    },
    "catatonic": {
      "id": "catatonic",
      "name": "Catatonic",
      "description": "Completely unresponsive",
      "duration": "until_rest",
      "effects": []
    }
  }
}
```
