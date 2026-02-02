# Handoff: Flexible XML Parsers & Error Handling

**Date**: 2026-02-01
**Handoff Number**: 007

---

## Overview/Summary

Completed refactoring of the XML parsers to be flexible with LLM output variations, and improved error handling in the world generation workflow. The situation parser was the last blocker - it was failing on missing `<risks>` tags. Now all parsers gracefully handle missing/malformed XML by providing sensible defaults.

Also added validation to the assembly node to prevent the UI from navigating to the world page when generation fails silently.

## Background/Context

The deterministic world generation workflow (handoff 006) was working but parsers were too strict:
- `parseSituationsXML` required exact XML structure with `<stakes>`, `<risks>`, `<actors>`, etc.
- When LLM output didn't match exactly, parsing threw errors
- Nodes caught errors and returned empty arrays, but workflow continued
- Assembly created world pack with missing content, marked "complete"
- UI navigated to world page despite failures

The other parsers (archetype, monster, item, encounter, location, npc, arc) had already been made flexible earlier. Situation parser was the last one.

## Current State

What has been completed:
- [x] Refactored `situation-parser.ts` to be fully flexible
- [x] Changed all helper function params from `string | null` to `string | undefined`
- [x] Added proper discriminated union types for clock triggers
- [x] Added minimum content validation in `assembleWorldPackNode`
- [x] Build passes successfully

What remains:
- [ ] End-to-end test of world generation
- [ ] Verify situations and arcs are now generated correctly
- [ ] Potentially tune prompts if LLM output is consistently missing expected tags

## Technical Approach

### Parser Flexibility Pattern

All parsers now follow this pattern:
```typescript
// Try multiple tag names, provide defaults
const stakesBlock = extractTag(block, "stakes");
const risks = stakesBlock
  ? extractAllTags(stakesBlock, "risk")
  : [description || "Unknown risks"];

// Map values to valid enum values
const statusMap: Record<string, Status> = { ... };
const status = statusMap[rawValue] ?? "active";
```

### Assembly Validation

Added validation before marking "complete":
```typescript
const contentIssues: string[] = [];
if (state.archetypes.length === 0) contentIssues.push("archetypes");
if (state.monsters.length === 0) contentIssues.push("monsters");
// ... etc

if (contentIssues.length > 0) {
  return { phase: "error", error: `Missing ${contentIssues.join(", ")}` };
}
```

### Type Fixes

Changed function signatures from `string | null` to `string | undefined` to match `extractTag`'s return type:
```typescript
// Before (wrong)
function parseStakes(stakesBlock: string | null, ...)

// After (correct)
function parseStakes(stakesBlock: string | undefined, ...)
```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `packages/tools/src/generation/parsers/situation-parser.ts` | Fully rewritten to be flexible |
| `packages/agents/src/graph/world-gen-nodes.ts` | Added content validation in assembleWorldPackNode |
| `packages/tools/src/generation/xml-parser.ts` | Reference - extractTag returns `string \| undefined` |
| `/Users/kj/.claude/plans/stateful-stargazing-hollerith.md` | Original plan for deterministic workflow |

### Other Parsers (already flexible)
| Parser | File |
|--------|------|
| Archetype | `packages/tools/src/generation/parsers/archetype-parser.ts` |
| Monster | `packages/tools/src/generation/parsers/monster-parser.ts` |
| Item | `packages/tools/src/generation/parsers/item-parser.ts` |
| Encounter | `packages/tools/src/generation/parsers/encounter-parser.ts` |
| Location | `packages/tools/src/generation/parsers/location-parser.ts` |
| NPC | `packages/tools/src/generation/parsers/npc-parser.ts` |
| Arc | `packages/tools/src/generation/parsers/arc-parser.ts` |

## Acceptance Criteria

- [x] All parsers handle missing XML tags gracefully
- [x] TypeScript compiles without errors
- [ ] World generation completes successfully with all content types
- [ ] UI only navigates to world page on true success
- [ ] Situations and arcs are generated (previously failing)

## Open Questions/Considerations

1. **Prompt Alignment**: If situations continue to fail, the prompt in `world-gen-nodes.ts` may need adjustment to better guide LLM output format

2. **Optional vs Required Content**: Currently archetypes, monsters, items, locations, NPCs are required; situations and arcs are optional (warnings only). Is this the right balance?

3. **Retry Logic**: No retry logic exists for failed content generation. If a parser fails, the content is just missing. Consider adding retry for critical failures.

4. **Clock Parsing**: The situation clock parsing is complex and wrapped in try-catch. If clocks are important, may need more robust handling.

## Next Steps

1. **Test end-to-end**: Run a world generation and verify all content types are created
   ```bash
   cd apps/web && pnpm dev
   # Navigate to /generate, enter a seed, watch console
   ```

2. **Check logs for warnings**: Look for `[generateSituationsNode]` and `[assembleWorldPackNode]` messages

3. **If situations still fail**: Check the actual LLM output format vs what the parser expects. The parser now provides defaults, but if the `<situations>` wrapper tag is missing entirely, it will still fail.

4. **Commit the changes**:
   ```bash
   git add packages/tools/src/generation/parsers/situation-parser.ts
   git add packages/agents/src/graph/world-gen-nodes.ts
   git commit -m "Make situation parser flexible, add assembly validation"
   ```

---

## Files Changed (Uncommitted)

```
packages/agents/src/graph/world-gen-nodes.ts
packages/tools/src/generation/parsers/situation-parser.ts
```
