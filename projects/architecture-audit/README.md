# Architecture Audit: World Generation & Game System

## Overview

Comprehensive audit of the rpg-mcp architecture, identifying strengths and areas for improvement.

### Audit Date
2026-01-30

### Findings Summary

| Aspect | Score | Status |
|--------|-------|--------|
| Package Boundaries | Excellent | No changes needed |
| Type Safety | Excellent | No changes needed |
| Determinism | Excellent | No changes needed |
| Extensibility | Excellent | No changes needed |
| Validation | Good | **Improved** - cycle detection added |
| Content Merging | Good | **Improved** - deep merge added |
| Schema Duplication | Fair | Documented for future refactor |

---

## Completed Improvements

### 1. Cycle Detection in Situation Validation

**File:** `packages/mcp-server/src/tools/worldpack/validate.ts`

**Problem:** Situations can reference each other via leads, creating potential circular chains (A→B→C→A) that could confuse gameplay navigation.

**Solution:** Added `detectSituationCycles()` function using DFS to detect and report circular lead chains.

**Example Output:**
```
Warning: Circular lead chain detected: cult_ritual → investigate_warehouse → discover_cult → cult_ritual
```

### 2. Deep Merge for World Pack Assembly

**File:** `packages/mcp-server/src/tools/worldpack/assemble.ts`

**Problem:** The `mergeById()` function used shallow spread (`{...base, ...expansion}`), causing expanded content to lose base properties if the expansion didn't include them.

**Before:**
```typescript
// Base archetype
{ id: "fighter", features: [...], starting: {...} }

// Expansion (adds skills)
{ id: "fighter", skillProgression: [...] }

// Result: LOST features!
{ id: "fighter", skillProgression: [...] }
```

**After:**
```typescript
// Result: features preserved, skills added
{ id: "fighter", features: [...], starting: {...}, skillProgression: [...] }
```

**Solution:** Implemented `deepMerge()` that recursively merges nested objects while allowing arrays to be fully replaced (for intentional overrides).

---

## Future Improvement: Zod/JSON Schema Unification

**Priority:** Medium
**Effort:** High (touches ~80 tools)
**Risk:** Low (backward compatible)

### Problem

Every tool manually maintains both a Zod schema and JSON schema:

```typescript
// Zod schema (for runtime validation)
const InputSchema = z.object({
  sessionId: z.string(),
  characterId: z.string(),
});

// JSON schema (for MCP protocol) - DUPLICATED!
export const tool: MCPToolEntry = {
  inputSchema: {
    type: "object",
    properties: {
      sessionId: { type: "string" },
      characterId: { type: "string" },
    },
    required: ["sessionId", "characterId"],
  },
  handler: async (args) => {
    const input = InputSchema.parse(args);
    // ...
  }
};
```

This duplication exists in ~80 tools, totaling ~8600+ lines of redundant schema definitions.

### Solution

Use `zod-to-json-schema` to automatically derive JSON schemas from Zod:

```typescript
import { zodToJsonSchema } from "zod-to-json-schema";

const InputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  characterId: z.string().describe("Character performing the action"),
});

export const tool: MCPToolEntry = {
  inputSchema: zodToJsonSchema(InputSchema),
  handler: async (args) => {
    const input = InputSchema.parse(args);
    // ...
  }
};
```

### Benefits

- Eliminates ~4000 lines of duplicated schema definitions
- Single source of truth for validation
- Descriptions only need to be written once (in Zod `.describe()`)
- Type inference works better with Zod alone

### Implementation Plan

1. Add `zod-to-json-schema` dependency to `@rpg-mcp/mcp-server`
2. Create helper function `createTool(name, description, schema, handler)`
3. Migrate tools one module at a time, starting with simplest (dice, sessions)
4. Validate MCP protocol compatibility after each migration
5. Update CLAUDE.md with new tool creation pattern

### Files Affected

| Directory | Files | Tools |
|-----------|-------|-------|
| `tools/` | 20 | ~45 |
| `tools/generation/` | 11 | ~11 |
| `tools/expansion/` | 5 | ~4 |
| `tools/worldpack/` | 7 | ~14 |
| `tools/books/` | 4 | ~3 |

---

## Other Observations

### Type Assertions in Generation Tools

Generation tools use `as` casts for LLM-generated content:

```typescript
const worldSeed = session.generation.worldSeed as {
  name: string;
  // ...
};
```

**Recommendation:** Validate with Zod immediately after LLM generation to fail fast on invalid structure.

### Clock/Lead State Persistence

Active clocks copy data from world pack into session state. If the world pack is updated, runtime state becomes stale.

**Recommendation:** Store references (situationId, clockId) rather than copies. Fetch current data from world pack at runtime.

### Large World Pack Loading

Lookup tools load entire world pack to retrieve single entities. May need indexing for 1000+ entity worlds.

**Status:** Acceptable for current scale. Monitor if world packs grow significantly.

---

## Testing Notes

After these changes:
- Run `pnpm build` to verify TypeScript compiles
- Run `pnpm test` to verify existing tests pass
- Test cycle detection with a world pack containing circular leads
- Test deep merge by expanding an archetype and verifying base properties preserved
