# Handoff: Deterministic World Generation Workflow

**Date**: 2026-02-01
**Handoff Number**: 006

---

## Overview/Summary

Replaced the tool-calling agent pattern for world generation with a deterministic LangGraph workflow using the Send API for true parallel execution. This reduces token usage from ~100K+ to ~30K and enables 7+2 parallel worker execution for faster generation.

## Background/Context

- The old `world-gen-builder.ts` used a ReAct-style tool-calling agent where the LLM decided each step
- The workflow is actually predetermined: seed → wave1 (7 parallel) → wave2 (2 parallel) → assembly
- Agent decision-making added unnecessary token overhead and unpredictable ordering
- Reference implementation in RPGA codebase proved the Send API pattern works

### Why This Change

| Metric        | Before (Agent)   | After (Workflow) |
| ------------- | ---------------- | ---------------- |
| LLM calls     | ~50+             | ~12              |
| Token usage   | ~100K+           | ~30K             |
| Parallelism   | Sequential       | 7+2 parallel     |
| Wave ordering | Prompt-dependent | Graph-enforced   |

## Current State

What has been completed:

- [x] Created `world-gen-state.ts` with state annotation and reducers
- [x] Created `world-gen-nodes.ts` with all 12 node functions
- [x] Created `world-gen-workflow.ts` with graph builder using Send API
- [x] Updated `run/route.ts` to use `createWorldGenWorkflow()`
- [x] Deleted legacy `world-gen-builder.ts`
- [x] Updated `apps/agent/src/world-gen.ts` to use new workflow
- [x] Updated documentation
- [ ] End-to-end testing in progress (user is testing)

## Technical Approach

### Workflow Architecture

```
START → generateSeed → [7 parallel workers] → wave1Complete → [2 parallel workers] → assembleWorldPack → END
                            ↓                                        ↓
                   generateArchetypes                      generateSituations
                   generateMonsters                        generateArcs
                   generateItems
                   generateEncounters
                   generateLocations
                   generateNPCs
                   generateNarrative
```

### Key Patterns

1. **Send API for parallelism**: `dispatchWave1Workers()` returns `Send[]` to fan out to 7 workers
2. **State reducers**: Arrays use `reducer: (a, b) => a.concat(b)` to collect parallel results
3. **Convergence nodes**: `wave1Complete` and `assembleWorldPack` wait for all parallel workers
4. **Progress publishing**: `setProgressPublisher()` callback allows API route to inject event bus updates
5. **Simplified type export**: `WorldGenWorkflow` interface avoids TypeScript serialization limits

### Type Workaround

The compiled StateGraph has a complex inferred type that exceeds TS serialization limits. Solved by:

- Defining a simplified `WorldGenWorkflow` interface with just `invoke()` and `stream()`
- Using type assertion in `createWorldGenWorkflow()`

## Key Files and Documentation

| File                                               | Purpose                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------- |
| `packages/agents/src/graph/world-gen-state.ts`     | State annotation with reducers for parallel collection              |
| `packages/agents/src/graph/world-gen-nodes.ts`     | 12 node functions (seed, 7 wave1, wave1Complete, 2 wave2, assembly) |
| `packages/agents/src/graph/world-gen-workflow.ts`  | Graph definition with Send API dispatch                             |
| `apps/web/src/app/api/generate/run/route.ts`       | API endpoint using `createWorldGenWorkflow()`                       |
| `apps/agent/src/world-gen.ts`                      | LangGraph server export                                             |
| `~/.claude/plans/stateful-stargazing-hollerith.md` | Original implementation plan                                        |

## Acceptance Criteria

- [ ] World generation completes successfully from `/generate` page
- [ ] Progress updates appear in real-time via WebSocket
- [ ] All content types generated (archetypes, monsters, items, encounters, locations, NPCs, narrative, situations, arcs)
- [ ] World pack saved to Payload CMS with status "draft"
- [ ] No errors in console logs

## Open Questions/Considerations

1. **Error handling**: Each node catches errors and sets `phase: "error"` - may want more granular error recovery
2. **Retry logic**: Currently no retry on individual node failures
3. **Content validation**: Parsers may fail on malformed LLM output - consider fallback/retry
4. **LangGraph server**: `apps/agent` now uses simplified workflow interface - verify it works with LangGraph CLI

## Next Steps

1. **Complete E2E testing**: Run full generation from `/generate` page
2. **Monitor logs**: Check for parallel execution evidence (`[dispatchWave1Workers] Dispatching 7 parallel workers`)
3. **Verify content quality**: Review generated world pack for completeness
4. **Performance measurement**: Compare generation time vs old approach
5. **Consider cleanup**: Remove any unused parser code if generation succeeds

---

## 2026-04-30 update — superseded by current architecture

This handoff captures the original deterministic-workflow migration
(Feb 2026). The architecture has evolved substantially since then —
notably:

- **9 domains, not 8**: factions added as a third wave-2 worker (PR #244)
- **Seed manifest coordination**: the seed step now pre-allocates
  canonical IDs for every entity across all 9 domains. Wave generators
  consume the manifest rather than inventing IDs in parallel (PR #245).
- **Six-layer cross-reference defense**: prefix normalization,
  structured-only encounter blocks, seed retry-with-feedback (parse +
  count shortage), fuzzy-resolve against the manifest (PR #246, #247).

For the current canonical reference see
[`packages/agents/README.md`](../packages/agents/README.md).
The "Open Questions" above (retry logic, parser fallbacks, content
validation) are all addressed in the current architecture.
