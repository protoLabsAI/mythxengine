# M0 Phase 2: Type System Completion

**Duration**: 0.5 weeks (2-3 days)
**Owner**: Backend Lead
**Dependencies**: Phase 1 complete
**Parallel Work**: Phase 3 (Icon System)

---

## Overview

Ensure all TypeScript types are complete, exported, and consistent across packages. Most type work happens in Phase 1, but this phase catches gaps and validates the type system.

**Goal**: Zero `any` types, zero type errors, complete exports.

---

## Tasks

### 1. Type Audit (1 day)

**Search for type issues**:

```bash
# Find any 'any' types
rg ":\s*any" packages/ --type ts

# Find missing exports
rg "export type|export interface" packages/types/src/ | sort

# Check for implicit any
pnpm tsgo --noEmit --strict
```

**Fix**:

- [ ] Replace all `any` with proper types
- [ ] Add missing type exports
- [ ] Fix implicit any errors

**Files to Check**:

- `packages/types/src/game/*.ts`
- `packages/types/src/session/*.ts`
- `packages/engine/src/**/*.ts`
- `packages/tools/src/**/*.ts`

---

### 2. Type Export Validation (1 day)

**Ensure all types are exported from index files**:

**Check**:

- [ ] `packages/types/src/game/index.ts` exports all game types
- [ ] `packages/types/src/session/index.ts` exports all session types
- [ ] `packages/types/src/index.ts` re-exports everything

**Pattern**:

```typescript
// packages/types/src/game/index.ts
export * from "./character.js";
export * from "./mechanics.js";
export * from "./outcome.js"; // NEW
export * from "./gm-moves.js"; // NEW
export * from "./stress.js"; // NEW
export * from "./inventory.js";
// ... etc
```

**Verification**:

```typescript
// Test imports work from consuming packages
import { OutcomeType, Position, EffectLevel, GMMove, StressTracker } from "@mythxengine/types";
```

---

### 3. Schema Validation (0.5 days)

**Ensure Zod schemas match TypeScript types**:

**Tasks**:

- [ ] Verify `CharacterSchema` includes optional `stress` field
- [ ] Verify `SessionStateSchema` includes new fields
- [ ] Verify all tool input schemas match their TypeScript interfaces

**Pattern**:

```typescript
// Type
export interface StressTracker {
  current: number;
  max: number;
  trauma: Trauma[];
}

// Schema (must match!)
export const StressTrackerSchema = z.object({
  current: z.number(),
  max: z.number(),
  trauma: z.array(TraumaSchema),
});

// Infer type from schema (ensures they stay in sync)
export type StressTracker = z.infer<typeof StressTrackerSchema>;
```

**Files**:

- `packages/types/src/game/character.ts`
- `packages/types/src/session/state.ts`
- `packages/tools/src/*/schemas.ts` (various)

---

### 4. Type Documentation (0.5 days)

**Add TSDoc comments to all major types**:

**Example**:

```typescript
/**
 * Five-tier outcome system inspired by Forged in the Dark.
 *
 * @remarks
 * - critical_success: Margin ≥10 or natural 20
 * - success: Margin ≥0
 * - partial: Margin -4 to -1 ("Yes, but...")
 * - failure: Margin <-4
 * - critical_failure: Natural 1
 */
export type OutcomeType =
  | "critical_success"
  | "success"
  | "partial"
  | "failure"
  | "critical_failure";

/**
 * Risk level for an action, determines consequences on failure.
 *
 * @remarks
 * - controlled: Safe approach, minor consequences
 * - risky: Standard stakes (default)
 * - desperate: High danger, severe consequences
 */
export type Position = "controlled" | "risky" | "desperate";
```

**Files**:

- `packages/types/src/game/outcome.ts`
- `packages/types/src/game/gm-moves.ts`
- `packages/types/src/game/stress.ts`

---

### 5. Cross-Package Type Consistency (0.5 days)

**Ensure consuming packages use correct types**:

**Tasks**:

- [ ] `@mythxengine/engine` imports types from `@mythxengine/types`, not inline definitions
- [ ] `@mythxengine/tools` imports types from `@mythxengine/types` and `@mythxengine/engine`
- [ ] `@mythxengine/mcp-server` imports types correctly
- [ ] `apps/web` imports types correctly

**Anti-Pattern (fix these)**:

```typescript
// ❌ BAD: Redefining types locally
type OutcomeType = "success" | "failure";

// ✅ GOOD: Import from source package
import { OutcomeType } from "@mythxengine/types";
```

**Verification**:

```bash
# Search for duplicate type definitions
rg "type OutcomeType|interface OutcomeType" --type ts

# Should only find it in packages/types/src/game/outcome.ts
```

---

## Deliverables

### Type Safety

- [ ] Zero `any` types in packages/types
- [ ] Zero `any` types in packages/engine
- [ ] Zero implicit any errors
- [ ] All exports properly typed

### Documentation

- [ ] TSDoc comments on all major types
- [ ] Type usage examples in docs
- [ ] Migration notes for breaking changes

### Validation

- [ ] `pnpm tsgo --noEmit --strict` passes
- [ ] All packages build successfully
- [ ] Import statements verified

---

## Verification Commands

```bash
# 1. Strict type check
pnpm tsgo --noEmit --strict

# 2. Build all packages
pnpm build

# 3. Check for 'any' types
rg ":\s*any" packages/ --type ts | wc -l
# Should output: 0

# 4. Verify exports
node -e "
  const types = require('./packages/types/dist/index.js');
  console.log('OutcomeType:', types.OutcomeType);
  console.log('Position:', types.Position);
  console.log('GMMove:', types.GMMove);
"
```

---

## Common Issues & Fixes

### Issue: Circular Dependencies

**Symptom**: `Cannot access 'X' before initialization`

**Fix**:

```typescript
// ❌ BAD: Circular import
// character.ts
import { Session } from "./session.js";

// session.ts
import { Character } from "./character.js";

// ✅ GOOD: Use forward reference
// character.ts
export interface Character {
  sessionId: string; // Just reference ID, not full type
}
```

---

### Issue: Schema/Type Mismatch

**Symptom**: Runtime validation fails despite TypeScript passing

**Fix**:

```typescript
// ✅ Always infer type from schema
export const StressTrackerSchema = z.object({
  current: z.number(),
  max: z.number(),
  trauma: z.array(TraumaSchema),
});

// Derive type from schema (single source of truth)
export type StressTracker = z.infer<typeof StressTrackerSchema>;
```

---

## Handoff Checklist

Phase 2 is **complete** when:

- [ ] Zero type errors in strict mode
- [ ] All types exported from index files
- [ ] Zod schemas match TypeScript types
- [ ] TSDoc comments added
- [ ] No duplicate type definitions across packages
- [ ] Build succeeds
- [ ] Team notified that types are stable

**Next Phase**: [Phase 3: Icon System](./phase-3-icon-system.md) (likely already complete in parallel)

---

## Reference

- TypeScript Handbook: https://www.typescriptlang.org/docs/
- Zod Documentation: https://zod.dev
- TSDoc Guide: https://tsdoc.org
