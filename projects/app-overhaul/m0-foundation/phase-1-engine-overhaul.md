# M0 Phase 1: Engine Overhaul

**Duration**: 1.5 weeks
**Owner**: Backend Lead
**Dependencies**: None - can start immediately
**Parallel Work**: Phase 3 (Icon System) can run simultaneously

---

## Overview

Implement Forged in the Dark inspired mechanics: three-tier outcomes, stress, position/effect framing, and GM moves. This is the foundation of all game mechanics going forward.

**Reference**: `projects/engine-overhaul/` (existing plan)

---

## Sub-Phases

### Sub-Phase 0: Critical Fixes (2 days)

**Goal**: Fix existing issues before adding new features

**Tasks**:

- [ ] Add `armorValue?: number` to `CharacterEquipment` type
- [ ] Update `getArmorValue()` to prefer explicit field over parsing
- [ ] Fix all ESLint unused variable errors
- [ ] Add explicit `armor` field to Character schema

**Files**:

- `packages/types/src/game/character.ts`
- `packages/engine/src/mechanics/combat.ts`

**Verification**:

```bash
pnpm --filter @mythxengine/engine test
pnpm tsgo --noEmit
```

---

### Sub-Phase 1: Core Types (2 days)

**Goal**: Define all new types for outcome system

**Tasks**:

- [ ] Create `packages/types/src/game/outcome.ts`
  - `OutcomeType` enum
  - `OutcomeThresholds` config
  - `TestResult` extended with `outcome` field
  - `AttackResult` extended with `outcome` and `grazeDamage`
- [ ] Create `packages/types/src/game/gm-moves.ts`
  - `GMMove` type (all 14+ move variants)
  - `GM_MOVE_MATRIX` constant
- [ ] Create `packages/types/src/game/stress.ts`
  - `StressTracker` interface
  - `Trauma` type
- [ ] Extend `Character` type with optional `stress?: StressTracker`
- [ ] Extend `MechanicsConfig` with outcome thresholds

**Files**:

- `packages/types/src/game/outcome.ts` (new)
- `packages/types/src/game/gm-moves.ts` (new)
- `packages/types/src/game/stress.ts` (new)
- `packages/types/src/game/character.ts` (extend)
- `packages/types/src/game/mechanics.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/types build
pnpm tsgo --noEmit
```

**Types to Define**:

```typescript
// outcome.ts
export type OutcomeType =
  | "critical_success"
  | "success"
  | "partial"
  | "failure"
  | "critical_failure";

export interface OutcomeThresholds {
  criticalSuccess: number; // default 10
  success: number; // default 0
  partial: number; // default -4
  criticalFailure?: number; // optional explicit threshold
}

export interface TestResult {
  // Existing fields
  total: number;
  margin: number;
  difficulty: number;
  success: boolean; // KEEP for backwards compat

  // New fields
  outcome: OutcomeType;
  naturalRoll?: number;
  suggestedMoves?: GMMove[];
  clocksTicked?: Array<{ clockId: string; newStage: number }>;
}

// gm-moves.ts
export type GMMove =
  | "inflict_harm"
  | "use_their_flaw"
  | "reveal_unwelcome_truth"
  | "show_signs_of_doom"
  | "tick_clock"
  | "drain_resources"
  | "put_someone_in_spot"
  | "offer_hard_bargain"
  | "turn_move_against_them"
  | "separate_them"
  | "capture_someone"
  | "introduce_new_threat";

export const GM_MOVE_MATRIX: Record<Position, Record<OutcomeType, GMMove[]>>;

// stress.ts
export interface StressTracker {
  current: number;
  max: number;
  trauma: Trauma[];
}

export interface Trauma {
  id: string;
  name: string;
  description: string;
  acquiredAt: string; // ISO timestamp
}
```

---

### Sub-Phase 2: Engine Resolution (3 days)

**Goal**: Update core engine functions to use outcomes

**Tasks**:

- [ ] Create `packages/engine/src/mechanics/outcome.ts`
  - `determineOutcome(margin, natural, thresholds)` function
  - `selectGMMoves(position, outcome)` function
- [ ] Update `packages/engine/src/mechanics/test.ts`
  - Modify `resolveTest()` to calculate outcome
  - Add `suggestedMoves` to result
  - Maintain `success` boolean for backwards compat
- [ ] Update `packages/engine/src/mechanics/combat.ts`
  - Modify `resolveAttack()` to calculate outcome
  - Add graze damage (50% of full) on partial
  - Add `suggestedMoves` to AttackResult
- [ ] Create `packages/engine/src/mechanics/stress.ts`
  - `pushRoll(character, cost)` function
  - `resistConsequence(character, severity)` function
  - `flashback(character, cost)` function
  - `recoverStress(character, restType)` function
  - `addTrauma(character, trauma)` function

**Files**:

- `packages/engine/src/mechanics/outcome.ts` (new)
- `packages/engine/src/mechanics/stress.ts` (new)
- `packages/engine/src/mechanics/test.ts` (modify)
- `packages/engine/src/mechanics/combat.ts` (modify)

**Implementation Example**:

```typescript
// outcome.ts
export function determineOutcome(
  margin: number,
  naturalRoll: number,
  thresholds: OutcomeThresholds,
  criticalRolls: { success: number[]; failure: number[] }
): OutcomeType {
  // Natural roll overrides
  if (criticalRolls.success.includes(naturalRoll)) {
    return "critical_success";
  }
  if (criticalRolls.failure.includes(naturalRoll)) {
    return "critical_failure";
  }

  // Margin-based outcomes
  if (margin >= thresholds.criticalSuccess) return "critical_success";
  if (margin >= thresholds.success) return "success";
  if (margin >= thresholds.partial) return "partial";
  return "failure";
}

export function selectGMMoves(position: Position, outcome: OutcomeType): GMMove[] {
  return GM_MOVE_MATRIX[position][outcome] || [];
}
```

**Verification**:

```bash
pnpm --filter @mythxengine/engine test
```

---

### Sub-Phase 3: Tools Layer (3 days)

**Goal**: Update tools to use new engine mechanics

**Tasks**:

- [ ] Update `packages/tools/src/dice/roll-test.ts`
  - Accept `position?: Position` and `effectLevel?: EffectLevel` params
  - Pass to engine `resolveTest()`
  - Include `suggestedMoves` in response
  - Support `autoTickClockIds` parameter
- [ ] Update `packages/tools/src/combat/attack.ts`
  - Return `outcome` and `grazeDamage`
  - Include `suggestedMoves`
  - Support `autoTickClockIds`
- [ ] Create `packages/tools/src/stress/` directory
  - `push-roll.ts` - Spend 2 stress for +1d6 bonus
  - `resist-consequence.ts` - Spend 1-3 stress to reduce severity
  - `flashback.ts` - Spend 2 stress for retroactive prep
  - `recover-stress.ts` - Recover stress during rest
- [ ] Update tool exports in `packages/tools/src/index.ts`

**Files**:

- `packages/tools/src/dice/roll-test.ts` (modify)
- `packages/tools/src/combat/attack.ts` (modify)
- `packages/tools/src/stress/push-roll.ts` (new)
- `packages/tools/src/stress/resist-consequence.ts` (new)
- `packages/tools/src/stress/flashback.ts` (new)
- `packages/tools/src/stress/recover-stress.ts` (new)

**Tool Schemas**:

```typescript
// roll-test.ts input schema
export const RollTestInputSchema = z.object({
  sessionId: z.string(),
  characterId: z.string(),
  expression: z.string(),
  difficulty: z.number(),
  position: z.enum(["controlled", "risky", "desperate"]).optional(),
  effectLevel: z.enum(["limited", "standard", "great"]).optional(),
  autoTickClockIds: z.array(z.string()).optional(),
});

// push-roll.ts input schema
export const PushRollInputSchema = z.object({
  sessionId: z.string(),
  characterId: z.string(),
  cost: z.number().default(2),
});

// resist-consequence.ts input schema
export const ResistConsequenceInputSchema = z.object({
  sessionId: z.string(),
  characterId: z.string(),
  severity: z.enum(["minor", "moderate", "severe"]),
});
```

**Event Types**:

```typescript
// Add to packages/tools/src/events/types.ts
export const EventTypes = {
  // ... existing events
  STRESS_CHANGED: "STRESS_CHANGED",
  TRAUMA_GAINED: "TRAUMA_GAINED",
  ROLL_PUSHED: "ROLL_PUSHED",
  CONSEQUENCE_RESISTED: "CONSEQUENCE_RESISTED",
  FLASHBACK_USED: "FLASHBACK_USED",
} as const;
```

**Verification**:

```bash
pnpm --filter @mythxengine/tools test
pnpm build
```

---

### Sub-Phase 4: Tests & Documentation (2 days)

**Goal**: Comprehensive test coverage and docs

**Tasks**:

- [ ] Write unit tests for `outcome.ts`
  - Test margin thresholds
  - Test natural roll overrides
  - Test GM move selection
- [ ] Write unit tests for `stress.ts`
  - Test push roll stress costs
  - Test resist consequence costs by severity
  - Test recovery amounts
  - Test trauma addition
- [ ] Update integration tests
  - Test full roll flow with position/effect
  - Test backwards compatibility (old sessions)
  - Test clock auto-tick on partial/failure
- [ ] Update `CLAUDE.md` with new tools
  - Document stress mechanics
  - Document position/effect usage
  - Document GM move system
- [ ] Create migration guide for legacy sessions

**Files**:

- `packages/engine/src/mechanics/__tests__/outcome.test.ts` (new)
- `packages/engine/src/mechanics/__tests__/stress.test.ts` (new)
- `packages/tools/src/dice/__tests__/roll-test.test.ts` (update)
- `CLAUDE.md` (update)
- `docs/migration-guide.md` (new)

**Test Cases**:

```typescript
// outcome.test.ts
describe("determineOutcome", () => {
  it("returns critical_success on nat 20", () => {
    const outcome = determineOutcome(-5, 20, defaultThresholds, { success: [20], failure: [1] });
    expect(outcome).toBe("critical_success");
  });

  it("returns partial when margin is -1 to -4", () => {
    const outcome = determineOutcome(-3, 10, defaultThresholds, { success: [], failure: [] });
    expect(outcome).toBe("partial");
  });

  it("maintains backwards compat success boolean", () => {
    const result = resolveTest(/* ... */);
    expect(result.success).toBe(
      result.outcome === "critical_success" || result.outcome === "success"
    );
  });
});
```

**Verification**:

```bash
pnpm test
pnpm build
git diff CLAUDE.md  # Verify docs updated
```

---

## Deliverables

### Code

- [ ] All types defined in `@mythxengine/types`
- [ ] Engine functions return outcomes + GM moves
- [ ] 4 stress tools implemented
- [ ] Tests passing with >80% coverage

### Documentation

- [ ] `CLAUDE.md` updated with mechanics
- [ ] Migration guide for legacy sessions
- [ ] API docs for new tool parameters

### Verification Artifacts

- [ ] Test suite passing
- [ ] No TypeScript errors
- [ ] Build succeeds
- [ ] Manual MCP test transcript

---

## Handoff Checklist

Before marking Phase 1 complete:

- [ ] All sub-phases complete
- [ ] Tests passing (`pnpm test`)
- [ ] Type check clean (`pnpm tsgo --noEmit`)
- [ ] Build succeeds (`pnpm build`)
- [ ] PR merged to main
- [ ] Documentation updated
- [ ] Team notified that engine is ready

**Next Phase**: [Phase 2: Type System](./phase-2-type-system.md) (should be quick, mostly done in Phase 1)

---

## Reference

**Source Material**:

- `projects/engine-overhaul/` - Original detailed plan
- Blades in the Dark SRD - Position/Effect mechanics
- Apocalypse World - GM moves framework

**Key Patterns**:

- Margin-based outcomes with natural roll overrides
- Stress as universal meta-currency
- GM moves provide structured guidance, not prescriptive actions
- Backwards compatibility via `success` boolean field
