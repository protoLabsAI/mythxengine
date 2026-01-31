# Handoff: World Generation Orchestration Agent

**Date**: 2026-01-31
**Handoff Number**: 003

---

## Overview/Summary

Implemented a complete world generation orchestration agent using the LangGraph StateGraph pattern. This agent coordinates the multi-phase world generation workflow, delegating content generation tasks and assembling final world packs. Also created comprehensive documentation for creating new orchestration agents.

## Background/Context

The world generation system needed to move from the MCP-based approach to a LangGraph agent that could:
- Run as a registered graph in the LangGraph server
- Stream progress updates to the web UI
- Execute tools for content generation
- Handle errors gracefully and propagate them to the frontend

Key decisions made:
- **StateGraph pattern**: Follows the same architecture as `rpgAgent` for consistency
- **Centralized model config**: Uses `DEFAULT_MODELS` from `llm-config.ts` to avoid invalid model IDs
- **ToolNode wrapper**: Required because `ToolNode` expects `{ messages: BaseMessage[] }` but StateGraph passes full state
- **Error propagation**: Graph ends on error, API route tracks error state and doesn't send false "complete"

## Current State

What has been completed:
- [x] World gen graph builder (`packages/agents/src/graph/world-gen-builder.ts`)
- [x] Graph entry point (`apps/agent/src/world-gen.ts`)
- [x] LangGraph registration in `langgraph.json`
- [x] Web UI for world generation (`/generate` page)
- [x] SSE streaming API route (`/api/generate`)
- [x] Error propagation from agent to frontend
- [x] Documentation for creating orchestration agents
- [x] Agent README with setup instructions

What remains:
- [ ] End-to-end testing of full world generation workflow
- [ ] Verify all generation tools work correctly
- [ ] Test world pack assembly and persistence
- [ ] Add progress tracking within phases (wave1 individual tool progress)

## Technical Approach

### Graph Architecture

```
START → agent → (tool_calls?) → tools → agent → ... → END
                    ↓
              (error?) → END
```

The agent node:
1. Loads system prompt on first invocation
2. Invokes LLM with tools bound
3. Updates phase/progress based on tool calls
4. Catches errors and sets error state

The tools node:
- Wrapped `ToolNode` to extract messages from state
- Returns tool results back to state
- Catches errors and sets error phase

### Key Patterns Established

1. **Model Configuration**: Always use `DEFAULT_MODELS` from `llm-config.ts`
   ```typescript
   import { DEFAULT_MODELS } from "../config/llm-config.js";
   model: DEFAULT_MODELS.smart  // Never hardcode model IDs
   ```

2. **ToolNode Wrapper**: Required for StateGraph compatibility
   ```typescript
   function createToolExecutionNode(tools) {
     const toolNode = new ToolNode(tools);
     return async function(state, config) {
       const result = await toolNode.invoke({ messages: state.messages }, config);
       return { messages: result.messages || [] };
     };
   }
   ```

3. **Error State Routing**: Check error before continuing
   ```typescript
   function routeAfterAgent(state) {
     if (state.phase === "error" || state.error) return END;
     // ... continue routing
   }
   ```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `packages/agents/src/graph/world-gen-builder.ts` | StateGraph builder for world gen agent |
| `packages/agents/src/graph/index.ts` | Exports world gen builder |
| `packages/agents/src/config/llm-config.ts` | Centralized model configuration |
| `apps/agent/src/world-gen.ts` | LangGraph entry point |
| `apps/agent/langgraph.json` | Agent registration |
| `apps/web/src/app/generate/page.tsx` | World generation UI page |
| `apps/web/src/app/api/generate/route.ts` | SSE streaming endpoint |
| `apps/web/src/components/generate/` | UI components (input, progress, badges) |
| `docs/dev/langgraph/creating-orchestration-agents.md` | **New**: Agent creation guide |
| `apps/agent/README.md` | **New**: Agent server documentation |

## Acceptance Criteria

For this work to be considered complete:
- [x] World gen agent registered and callable via LangGraph server
- [x] `/generate` page renders and accepts campaign seed input
- [x] Progress updates stream to frontend
- [x] Errors propagate to frontend (not false success)
- [ ] Full generation workflow completes successfully
- [ ] World pack persisted to `data/worlds/`
- [ ] Redirect to world page shows valid world

## Open Questions/Considerations

1. **Tool execution order**: The current approach lets the LLM decide tool order. May want to enforce wave1 → wave2 ordering more strictly.

2. **Parallel execution**: The plan mentions parallel content generation (7 wave1 tools simultaneously). Current implementation is sequential. Consider using subagent delegation for true parallelism.

3. **Resume/recovery**: The `resume_generation` tool exists but isn't integrated into the graph. Need to add state persistence for recovery from interruption.

4. **Progress granularity**: Currently progress jumps between phases. Could track individual tool completion within phases.

5. **World pack validation**: Should validate the assembled world pack before marking complete.

## Next Steps

Concrete actions for the next developer:

1. **Test end-to-end generation**:
   ```bash
   cd apps/agent && pnpm dev
   cd apps/web && pnpm dev
   # Navigate to /generate, enter a campaign seed, verify completion
   ```

2. **Debug any tool failures**: Check agent logs for tool execution errors. Common issues:
   - Missing session creation before generation
   - Schema validation failures in save_generation_result
   - World pack assembly missing required content

3. **Verify world pack persistence**: After successful generation:
   ```bash
   ls -la data/worlds/
   # Should see {worldId}.world.json
   ```

4. **Consider parallel execution**: If generation is too slow, implement subagent delegation for wave1 tools (see plan file for architecture).

5. **Add integration tests**: Create tests that exercise the full generation workflow against a running agent server.

## Related Documents

- RPG Agent architecture: `docs/dev/langgraph/rpgagent-architecture.md`
- Creating agents guide: `docs/dev/langgraph/creating-orchestration-agents.md`
- Event bus architecture: `handoffs/004-event-bus-payload-architecture.md`
