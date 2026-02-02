# Stress Mechanics

A resource system allowing players to push their luck and resist consequences, inspired by Blades in the Dark.

## Overview

Stress is a universal currency that characters can spend to:
1. **Push rolls** - Add bonus dice after seeing a result
2. **Resist consequences** - Reduce or avoid harm
3. **Flashback** - Establish retroactive preparation

When stress exceeds maximum, the character gains **trauma** (permanent narrative consequence).

## Character Extension

**File**: `packages/types/src/game/character.ts`

```typescript
export interface StressTracker {
  current: number;
  max: number;  // Default: 9
}

export interface Character {
  // ... existing fields ...

  // NEW (optional for backwards compat)
  stress?: StressTracker;
  trauma?: string[];  // Permanent narrative consequences
}
```

### Default Values (Migration)

When loading existing characters without stress:

```typescript
if (!character.stress) {
  character.stress = { current: 0, max: 9 };
}
if (!character.trauma) {
  character.trauma = [];
}
```

## Stress Configuration

**File**: `packages/types/src/rules/mechanics.ts`

```typescript
export interface StressConfig {
  maxStress: number;              // Default: 9
  pushCost: number;               // Default: 2
  pushBonus: string;              // Default: "1d6"
  resistCost: number;             // Default: 2 (base)
  recoveryPerShortRest: number;   // Default: 2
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
```

## Engine Functions

**File**: `packages/engine/src/resolution/stress.ts`

### Push Roll

Spend stress to add bonus dice after seeing a roll result.

```typescript
export interface PushResult {
  bonus: number;           // Bonus to add to roll
  newStress: number;       // Updated stress value
  traumaTriggered: boolean; // True if exceeded max
}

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
```

### Resist Consequence

Spend stress to reduce or avoid a consequence.

```typescript
export interface ResistResult {
  reduced: boolean;        // True if consequence was reduced
  stressCost: number;      // Actual stress spent
  newStress: number;       // Updated stress value
}

export function resistConsequence(options: {
  character: Character;
  resistAbility: AbilityName;  // Ability to roll for reduction
  severity: "minor" | "moderate" | "severe";
  rng: RNG;
  rules: RulesContext;
}): ResistResult {
  const severityCost = { minor: 1, moderate: 2, severe: 3 };
  const baseCost = severityCost[options.severity];

  const currentStress = options.character.stress?.current ?? 0;
  const maxStress = options.character.stress?.max ?? 9;

  // Roll ability to potentially reduce cost
  const abilityMod = options.character.abilities[options.resistAbility];
  const rollResult = rollDice("d6", options.rng);
  const reduced = rollResult.total + abilityMod >= 5;

  const finalCost = reduced ? Math.max(1, baseCost - 1) : baseCost;
  const newStress = Math.min(currentStress + finalCost, maxStress);

  return {
    reduced,
    stressCost: finalCost,
    newStress,
  };
}
```

### Recover Stress

Recover stress during rest periods.

```typescript
export interface RecoveryResult {
  recovered: number;       // Amount recovered
  newStress: number;       // Updated stress value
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

## Tools

**Directory**: `packages/tools/src/stress/`

### push_roll

```typescript
export const PushRollInputSchema = z.object({
  sessionId: z.string(),
  characterId: z.string(),
  // Original roll context (for narrative)
  originalRoll: z.object({
    expression: z.string(),
    total: z.number(),
    outcome: OutcomeTypeSchema,
  }).optional(),
});

export const pushRollTool = defineSharedTool({
  name: "push_roll",
  description: "Spend stress (2) to add bonus dice (1d6) to a roll",
  inputSchema: PushRollInputSchema,
  emits: [EventTypes.STRESS_CHANGED],
  handler: async (input, ctx) => {
    const session = await ctx.sessions.get(input.sessionId);
    const character = session.characters[input.characterId];

    // Initialize stress if missing
    if (!character.stress) {
      character.stress = { current: 0, max: 9 };
    }

    const rng = createRNG(session.rng);
    const result = pushRoll({
      rng,
      currentStress: character.stress.current,
      maxStress: character.stress.max,
    });

    // Update character
    character.stress.current = result.newStress;

    // Handle trauma if triggered
    if (result.traumaTriggered && !character.trauma) {
      character.trauma = [];
    }

    session.rng = rng.getState();
    await ctx.sessions.save(session);

    emitStressChanged(ctx.eventBus, input.sessionId, {
      characterId: input.characterId,
      newStress: result.newStress,
      traumaTriggered: result.traumaTriggered,
    });

    return result;
  },
});
```

### resist_consequence

```typescript
export const resistConsequenceTool = defineSharedTool({
  name: "resist_consequence",
  description: "Spend stress to reduce a consequence's severity",
  inputSchema: ResistConsequenceInputSchema,
  emits: [EventTypes.STRESS_CHANGED],
  handler: async (input, ctx) => {
    // Similar pattern to push_roll
  },
});
```

### recover_stress

```typescript
export const recoverStressTool = defineSharedTool({
  name: "recover_stress",
  description: "Recover stress during a rest period",
  inputSchema: RecoverStressInputSchema,
  emits: [EventTypes.STRESS_RECOVERED],
  handler: async (input, ctx) => {
    // Similar pattern
  },
});
```

### flashback

```typescript
export const flashbackTool = defineSharedTool({
  name: "flashback",
  description: "Spend 2 stress to establish a past preparation",
  inputSchema: FlashbackInputSchema,
  emits: [EventTypes.STRESS_CHANGED],
  handler: async (input, ctx) => {
    // Fixed cost of 2 stress (confirmed design decision)
    const FLASHBACK_COST = 2;

    const session = await ctx.sessions.get(input.sessionId);
    const character = session.characters[input.characterId];

    if (!character.stress) {
      character.stress = { current: 0, max: 9 };
    }

    const newStress = character.stress.current + FLASHBACK_COST;
    const traumaTriggered = newStress > character.stress.max;

    character.stress.current = Math.min(newStress, character.stress.max);

    await ctx.sessions.save(session);

    return {
      stressCost: FLASHBACK_COST,
      newStress: character.stress.current,
      traumaTriggered,
      // The actual flashback content is narrative, not mechanical
      flashbackDescription: input.description,
    };
  },
});
```

## Trauma

**Confirmed decision**: Trauma is narrative only, no mechanical penalties.

When stress exceeds maximum:
1. Stress resets to max (not 0)
2. Character gains a trauma (narrative consequence)
3. GM interprets trauma in fiction

Example traumas:
- "Paranoid" - distrusts allies
- "Haunted" - sees visions
- "Reckless" - acts without thinking
- "Cold" - emotionally detached

```typescript
// Trauma is just a string array
character.trauma?.push("Haunted by the void");
```

The AI GM uses trauma for narrative hooks but doesn't apply mechanical penalties.

## Event Types

**File**: `packages/tools/src/events/channels.ts`

```typescript
export const EventTypes = {
  // ... existing events ...

  // NEW
  STRESS_CHANGED: "STRESS_CHANGED",
  TRAUMA_GAINED: "TRAUMA_GAINED",
  STRESS_RECOVERED: "STRESS_RECOVERED",
} as const;
```

## Usage Flow

### Push a Roll

```
1. Player makes a test → outcome: "failure"
2. Player: "I want to push this roll"
3. Tool: push_roll(sessionId, characterId)
4. Engine: roll 1d6 bonus, add 2 stress
5. Return: { bonus: 4, newStress: 5, traumaTriggered: false }
6. GM: Recalculates result with +4 bonus
```

### Resist a Consequence

```
1. Attack hits, dealing 8 damage
2. Player: "I want to resist some of that"
3. Tool: resist_consequence(sessionId, characterId, "moderate", "CON")
4. Engine: roll d6+CON, check if >= 5
5. Return: { reduced: true, stressCost: 1, newStress: 6 }
6. GM: Reduces damage to 4 (or adds complication instead)
```

### Flashback

```
1. Players face locked door
2. Player: "I flashback to picking the pocket of the guard earlier"
3. Tool: flashback(sessionId, characterId, "picked guard's pocket for keys")
4. Engine: add 2 stress
5. Return: { stressCost: 2, newStress: 4 }
6. GM: "You have the keys. The door opens."
```

## Reference Files

| File | Purpose |
|------|---------|
| `packages/types/src/game/character.ts` | Add stress/trauma fields |
| `packages/types/src/rules/mechanics.ts` | Add StressConfig |
| `packages/engine/src/resolution/stress.ts` | Core stress functions (NEW) |
| `packages/tools/src/stress/*.ts` | Tool implementations (NEW) |
| `packages/tools/src/events/channels.ts` | Add stress events |

## Notes

- Stress is optional - games without it still work
- AI GM should prompt players about push/resist opportunities
- Trauma creates roleplay hooks, not penalties
- Flashback is powerful but costs meaningful stress
