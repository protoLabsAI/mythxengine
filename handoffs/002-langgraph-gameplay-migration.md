# Handoff: LangGraph Gameplay Migration

**Date**: 2026-01-31
**Handoff Number**: 002

---

## Overview/Summary

Completed migration of 32 gameplay tools from MCP server to shared tools package, making LangGraph the canonical implementation for RPG gameplay. Enhanced 3 subagent prompts with detailed workflows and examples. Updated subagent tool access lists. The Claude Code plugin (`plugins/world-builder/`) is now deprecated for gameplay but kept for reference.

## Background/Context

The RPG MCP project had dual implementations:

1. **MCP Server** (`packages/mcp-server/`) - Original implementation with ~80 tools
2. **LangGraph Agent** (`packages/agents/`) - Newer implementation using deepagents SDK

The goal was to consolidate gameplay tools into `packages/tools/` (transport-agnostic) so both MCP and LangGraph can use them, with LangGraph being the primary path forward.

**Key architectural decisions:**

- Tools use `defineSharedTool()` helper with Zod schemas as single source of truth
- Tools access state via `ToolContext` (`ctx.sessions`, `ctx.worldPacks`, `ctx.eventBus`)
- Events emitted for real-time sync (combat updates, dice rolls, etc.)
- Prompts managed via `@mythxengine/prompts` package with Langfuse integration
- Subagents use deepagents SDK's `createSubAgentMiddleware` pattern

## Current State

What has been completed:

- [x] Phase 1: Combat Tools (8 tools) - `packages/tools/src/combat/`
- [x] Phase 2: Turn Coordination Tools (8 tools) - `packages/tools/src/turns/`
- [x] Phase 3: Clocks Tools (6 tools) - `packages/tools/src/clocks/`
- [x] Phase 4: Leads Tools (5 tools) - `packages/tools/src/leads/`
- [x] Phase 5: Relationships Tools (5 tools) - `packages/tools/src/relationships/`
- [x] Phase 6: Prompt Enhancement (3 prompts)
- [x] Phase 7: Subagent Tool Lists updated
- [x] Build passes

Remaining (optional verification):

- [ ] Unit tests for each tool domain (`__tests__/` folders)
- [ ] Integration test (`packages/agents/__tests__/gameplay-flow.test.ts`)
- [ ] Manual end-to-end testing via web app

## Technical Approach

### Shared Tool Pattern

Each tool follows this structure:

```typescript
// packages/tools/src/{domain}/{tool-name}.ts
import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";

export const ToolInputSchema = z.object({
  sessionId: z.string(),
  // ... other params
});

export const toolName = defineSharedTool({
  name: "tool_name",
  description: "...",
  inputSchema: ToolInputSchema,
  handler: async (input, ctx) => {
    const session = await ctx.sessions.get(input.sessionId);
    // ... implementation
    return result;
  },
});
```

### Subagent Architecture

Uses deepagents SDK with custom middleware (not `createDeepAgent` directly to avoid filesystem tools):

```typescript
const subagentMiddleware = createSubAgentMiddleware({
  defaultModel: "anthropic:claude-sonnet-4-5",
  subagents: [gmResearcher, deepRoleplay, aiPlayer],
});

const agent = createAgent({
  model: "anthropic:claude-sonnet-4-5",
  systemPrompt,
  tools: coordinatorTools,
  middleware: [todoListMiddleware(), subagentMiddleware, copilotkitMiddleware],
});
```

### Event Emission

Tools emit events for real-time UI updates:

```typescript
import { emitCombatEvent, EventTypes } from "../events/index.js";

// In handler:
emitCombatEvent(ctx.eventBus, EventTypes.COMBAT_STARTED, sessionId, { ... });
```

## Key Files and Documentation

| File                                                   | Purpose                                                   |
| ------------------------------------------------------ | --------------------------------------------------------- |
| `packages/tools/src/combat/`                           | 8 combat tools (start, attack, damage, conditions, turns) |
| `packages/tools/src/turns/`                            | 8 turn coordination tools (multi-player, AI players)      |
| `packages/tools/src/clocks/`                           | 6 situation clock tools (Alexandrian design)              |
| `packages/tools/src/leads/`                            | 5 lead/clue tools (Three Clue Rule support)               |
| `packages/tools/src/relationships/`                    | 5 NPC relationship tracking tools                         |
| `packages/tools/src/index.ts`                          | Exports all tools, aggregates into `allSharedTools`       |
| `packages/agents/src/subagents/llm-subagents.ts`       | Tool lists per subagent, factory functions                |
| `packages/agents/src/rpg-deep-agent.ts`                | Main agent factory with middleware setup                  |
| `packages/prompts/src/raw/deep-agent/gm-researcher.md` | GM lookup subagent (~220 lines)                           |
| `packages/prompts/src/raw/deep-agent/ai-player.md`     | AI companion subagent (~200 lines)                        |
| `packages/prompts/src/raw/deep-agent/deep-roleplay.md` | Method acting subagent (~346 lines)                       |

## Acceptance Criteria

- [x] All 32 gameplay tools migrated to `packages/tools/`
- [x] Tools follow `defineSharedTool()` pattern with Zod schemas
- [x] Subagent prompts enhanced with workflows and examples
- [x] No MCP-isms in prompts (`mcp__rpg__*` → bare function names)
- [x] No filesystem tool references in prompts
- [x] Subagent tool lists updated with new tools
- [x] `pnpm build` passes
- [ ] Unit tests for new tools (optional)
- [ ] Integration test for gameplay flow (optional)

## Open Questions/Considerations

1. **Deepagents Skills vs Current Approach**: The deepagents SDK has native "skills" support that could potentially replace the current prompt-based subagents. Decided to keep current architecture for:
   - Langfuse integration (prompt versioning, A/B testing)
   - Type-safe tool lists
   - Centralized audit trail
   - Build-time validation

2. **Model Naming**: Using `"anthropic:claude-haiku-4-5"` format. Should verify this resolves correctly in production.

3. **MCP Server Duplication**: The MCP server still has its own tool implementations. Eventually these should call the shared tools to avoid drift.

## Next Steps

1. **Add Unit Tests** (recommended):

   ```bash
   # Create test files for each domain
   packages/tools/src/combat/__tests__/start-combat.test.ts
   packages/tools/src/turns/__tests__/get-ai-player-context.test.ts
   # etc.
   ```

2. **Add Integration Test**:

   ```bash
   # Create gameplay flow test
   packages/agents/__tests__/gameplay-flow.test.ts
   ```

   Test: Load world → Create character → Start combat → Attack → AI turn → End combat

3. **Manual Testing**:

   ```bash
   pnpm build
   cd apps/agent && pnpm dev  # Start LangGraph server
   cd apps/web && pnpm dev    # Start web app
   # Navigate to /world/{worldId}/session/{sessionId}
   # Test combat, AI companions, clocks
   ```

4. **Future: Unify MCP Server Tools**:
   Have MCP server tools call shared tools instead of duplicating logic.

---

## Migration Reference

### Tool Counts by Domain

| Domain        | Tool Count | Files                                                                                                                                              |
| ------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Combat        | 8          | start-combat, roll-initiative, attack, apply-damage, add-combat-condition, next-turn, end-combat, get-combat-state                                 |
| Turns         | 8          | start-turns, get-current-turn, advance-turn, end-turns, request-player-input, submit-player-action, get-ai-player-context, submit-ai-player-action |
| Clocks        | 6          | start-situation-clock, tick-clock, get-active-clocks, pause-clock, resume-clock, check-clock-triggers                                              |
| Leads         | 5          | get-available-leads, reveal-lead, search-leads, get-discovered-leads, suggest-lead-opportunity                                                     |
| Relationships | 5          | get-relationship, initialize-relationship, update-relationship, list-relationships, get-npc-disposition                                            |
| **Total**     | **32**     |                                                                                                                                                    |

### Subagent Tool Access

| Subagent      | Key Tools                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Coordinator   | All core tools + combat + turns (subset) + clocks (subset) + reveal_lead + update_relationship        |
| GM Researcher | World lookups + search_leads + get_available_leads + list_relationships + get_active_clocks           |
| AI Player     | roll_dice, roll_test, get_character, get_ai_player_context, get_combat_state, submit_ai_player_action |
| Deep Roleplay | get_npc, get_location, get_situation, get_relationship, search_notes                                  |
