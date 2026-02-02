# GM Moves System

Structured guidance for the AI GM when players roll partial success or failure.

## Overview

In PbtA games, when players fail, the GM "makes a move" - a structured response that advances the fiction. This system provides the AI GM with:

1. **Move types** - Categories of GM responses
2. **Move matrix** - Position + Outcome → Suggested moves
3. **Narrative guidance** - How to describe each move

## GM Move Types

**File**: `packages/types/src/game/gm-moves.ts`

```typescript
export type GMMove =
  | "reveal_unwelcome_truth"    // Information that complicates things
  | "show_signs_of_doom"        // Foreshadow coming threat
  | "offer_hard_bargain"        // Success at a cost
  | "tick_clock"                // Advance a threat/progress clock
  | "separate_party"            // Split the group
  | "put_someone_in_spot"       // Put NPC or PC in danger
  | "use_their_flaw"            // Leverage character weakness
  | "drain_resources"           // Consume supplies, stress, HP
  | "turn_move_against_them"    // Action backfires
  | "inflict_harm";             // Deal damage directly
```

### Move Descriptions

| Move | Description | Example |
|------|-------------|---------|
| `reveal_unwelcome_truth` | Share information that changes the situation | "The vault is empty - someone got here first" |
| `show_signs_of_doom` | Hint at coming danger | "You hear guards mobilizing in the distance" |
| `offer_hard_bargain` | Give a choice with cost | "You can grab the artifact, but the ceiling is collapsing" |
| `tick_clock` | Advance a countdown | "The ritual clock advances to 4/6" |
| `separate_party` | Physically split the group | "The floor gives way, dropping half of you into darkness" |
| `put_someone_in_spot` | Endanger someone | "The merchant sees you - they're reaching for a panic button" |
| `use_their_flaw` | Leverage psychology | "Your claustrophobia triggers in the tight tunnel" |
| `drain_resources` | Deplete something | "Your torch sputters out. That was your last one." |
| `turn_move_against_them` | Backfire the action | "The locked door was a trap - you just triggered it" |
| `inflict_harm` | Deal direct damage | "The blade finds your shoulder. Take 4 damage." |

## Move Selection Matrix

The matrix maps **position** + **outcome** to suggested moves:

```typescript
export const GM_MOVE_MATRIX: Record<Position, Record<OutcomeType, GMMove[]>> = {
  controlled: {
    critical_success: [],  // No GM move needed
    success: [],           // No GM move needed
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

### Position Severity

| Position | Partial | Failure | Critical Failure |
|----------|---------|---------|------------------|
| Controlled | Minor setback | Moderate complication | Significant problem |
| Risky | Complication + some harm | Harm + complication | Severe harm + major complication |
| Desperate | Harm guaranteed | Severe harm | Catastrophic harm |

## Implementation

### GMMoveContext Interface

```typescript
export interface GMMoveContext {
  outcome: OutcomeType;
  position: Position;
  suggestedMoves: GMMove[];
  narrativeGuidance: string;
}
```

### getGMMoves Function

**File**: `packages/engine/src/resolution/outcome.ts`

```typescript
export function getGMMoves(
  outcome: OutcomeType,
  position: Position
): GMMove[] {
  return GM_MOVE_MATRIX[position]?.[outcome] ?? [];
}

export function buildGMMoveContext(
  outcome: OutcomeType,
  position: Position = "risky"
): GMMoveContext {
  const suggestedMoves = getGMMoves(outcome, position);
  const narrativeGuidance = generateNarrativeGuidance(outcome, position);

  return {
    outcome,
    position,
    suggestedMoves,
    narrativeGuidance,
  };
}
```

### Narrative Guidance Generation

```typescript
function generateNarrativeGuidance(
  outcome: OutcomeType,
  position: Position
): string {
  const templates: Record<Position, Record<OutcomeType, string>> = {
    controlled: {
      partial: "Minor setback - something goes slightly wrong but no real danger",
      failure: "Complication arises - the situation changes but no immediate harm",
      critical_failure: "Unexpected problem - something significant goes wrong",
      // success outcomes don't need guidance
      critical_success: "",
      success: "",
    },
    risky: {
      partial: "Success with a cost - they achieve their goal but something bad also happens",
      failure: "Things go wrong - harm or serious complication follows",
      critical_failure: "Disaster - severe consequences, possibly multiple",
      critical_success: "",
      success: "",
    },
    desperate: {
      partial: "Barely scrape through - harm is certain, but they survive",
      failure: "Heavy price - severe harm and things get worse",
      critical_failure: "Catastrophe - the worst possible outcome",
      critical_success: "",
      success: "",
    },
  };

  return templates[position]?.[outcome] ?? "";
}
```

## Tool Integration

### roll_test Output

```typescript
// In roll_test tool output
interface RollTestOutput {
  // ... existing fields ...

  outcome: OutcomeType;
  suggestedMoves?: GMMove[];        // Only on partial/failure
  consequenceGuidance?: string;      // Narrative help for AI GM
}
```

### Tool Handler

```typescript
// In roll_test handler
const result = resolveTest({ ...input, position, effectLevel });

let gmContext: GMMoveContext | undefined;
if (isPartialOrWorse(result.outcome)) {
  gmContext = buildGMMoveContext(result.outcome, position);
}

return {
  ...result,
  suggestedMoves: gmContext?.suggestedMoves,
  consequenceGuidance: gmContext?.narrativeGuidance,
};
```

## AI GM Prompting

The AI GM system prompt should include guidance on using moves:

```markdown
## On Partial Success or Failure

When a roll results in partial success or failure, the system suggests GM moves.
Choose ONE move from the suggestions and describe it narratively:

- **inflict_harm**: Describe damage dealt (scaled to position)
- **tick_clock**: Advance a relevant clock and describe the effect
- **reveal_unwelcome_truth**: Share information that complicates things
- **offer_hard_bargain**: Give a choice with meaningful cost
- **put_someone_in_spot**: Endanger an NPC or another PC
- **drain_resources**: Deplete equipment, stress, or time

Always describe the move in fiction, not mechanics. "The guard spots you" not "I use put_someone_in_spot".
```

## Clock Integration

**Confirmed**: Partial success ticks threat clocks.

```typescript
// When outcome is partial or failure
if (isPartialOrWorse(outcome) && suggestedMoves.includes("tick_clock")) {
  // AI GM should tick relevant clocks
  // This is handled narratively, not automatically
}
```

The AI GM decides which clock to tick based on narrative context.

## Example Flows

### Controlled + Partial

```
Player: "I carefully pick the lock on the study door"
GM sets: position = controlled, effect = standard
Roll: outcome = partial
Suggested moves: ["drain_resources", "reveal_unwelcome_truth"]
Guidance: "Minor setback - something goes slightly wrong but no real danger"

AI GM chooses reveal_unwelcome_truth:
"The lock clicks open, but as you enter, you notice the study has already been searched. Papers scattered, drawers open. Someone else is after the same thing."
```

### Risky + Failure

```
Player: "I charge the cultist and tackle them"
GM sets: position = risky
Roll: outcome = failure
Suggested moves: ["inflict_harm", "put_someone_in_spot", "tick_clock"]
Guidance: "Things go wrong - harm or serious complication follows"

AI GM chooses inflict_harm + tick_clock:
"The cultist sidesteps your charge and you slam into the altar. Take 4 damage. The ritual candles flare - the Summoning clock advances to 5/6."
```

### Desperate + Critical Failure

```
Player: "I leap across the chasm to grab the ledge"
GM sets: position = desperate
Roll: outcome = critical_failure
Suggested moves: ["inflict_harm", "turn_move_against_them", "tick_clock"]
Guidance: "Catastrophe - the worst possible outcome"

AI GM chooses turn_move_against_them + inflict_harm:
"Your fingers brush the ledge but find no grip. You plummet into darkness, slamming against rocks on the way down. Take 8 damage. You're now separated from the party at the bottom of a pit."
```

## Reference Files

| File | Purpose |
|------|---------|
| `packages/types/src/game/gm-moves.ts` | GMMove type, GM_MOVE_MATRIX (NEW) |
| `packages/engine/src/resolution/outcome.ts` | getGMMoves function (NEW) |
| `packages/tools/src/dice/roll-test.ts` | Return suggestedMoves on failure |

## Notes

- Moves are suggestions, not requirements - AI GM has discretion
- Always describe moves narratively, not mechanically
- Multiple moves can combine for severe outcomes
- Success outcomes never have GM moves
- The move list is intentionally small and focused
