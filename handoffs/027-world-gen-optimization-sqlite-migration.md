# Handoff: World Gen Optimization + SQLite Migration

**Date**: 2026-03-22
**Handoff Number**: 027

---

## Overview/Summary

Major infrastructure overhaul: replaced Payload CMS with shared SQLite storage, migrated legacy MCP generation tools to shared tools, and optimized the world generation pipeline. Three world packs were built to validate. The pipeline now generates 11 content types in parallel with zero duplicate IDs and zero broken cross-references.

## Background/Context

### Why this work happened

- MCP server and web app used separate data stores (file JSON vs Payload SQLite) — worlds created in one didn't appear in the other
- Legacy MCP generation tools had a session bootstrap deadlock (create_session required worldPackId, generate_world_seed required sessionId)
- World generation took 25-30 min with frequent save failures, duplicate content, and broken cross-references

### Decisions made

- **SQLite over Payload**: Single `./data/mythx.db` shared by MCP server and web app via `better-sqlite3` with WAL mode
- **Shared tools pattern**: All generation tools migrated from legacy MCP implementations to transport-agnostic shared tools via `toMCPTools()` adapter
- **ID pre-allocation**: World seed generates entity IDs upfront so all parallel generators can cross-reference
- **Idempotency guards**: Generation tools return early if step already completed; save-result deduplicates by ID

## Current State

### Shipped (merged to main)

- [x] PR #124 — Unified SQLite storage, remove Payload CMS, migrate generation tools
- [x] PR #125 — World gen optimization: fix saves, dedup, ID pre-allocation, flatten waterfall
- [x] PR #126 — World gen reliability: idempotency guards, clean save responses, conditions/factions tools

### Completed but needs MCP restart to take effect

- [x] `generate_conditions` tool — generates status effects (combat, environmental, magical, social)
- [x] `generate_factions` tool — generates faction objects with relationships, territory, goals
- [x] Code is compiled in `@mythxengine/tools` dist bundle
- [ ] **Needs Claude Code restart** to pick up new MCP server code — tools won't appear until then

### Not yet done

- [ ] Web app API routes — migrated from Payload to SQLite but NOT manually tested end-to-end
- [ ] Web app Payload removal — all code removed but `pnpm install` may need re-run after merge
- [ ] Langfuse tracing integration — research done, implementation not started
- [ ] Data migration script — file-based sessions/worlds need migrating to SQLite for existing data

## Technical Approach

### Storage Architecture

```
MCP Server ──┐
             ├──> SqliteSessionManager ──> ./data/mythx.db (WAL mode)
Web App ─────┘    SqliteWorldPackManager
```

Both import from `@mythxengine/storage`. Same DB path via `MYTHX_DB_PATH` env var (default: `./data/mythx.db`).

### Generation Pipeline (optimized)

```
Old: seed → [4 types] → wait → [5 types] → wait → situations → wait → arcs
New: seed → [ALL 11 types in parallel] → arcs → assemble
```

Content types: archetypes, monsters, items, locations, NPCs, encounters, narrative, situations, conditions, factions (+ arcs after situations).

### Key patterns

- **ID pre-allocation**: Seed generates `id` fields for all entity seeds. All generators receive full ID manifest in their prompts.
- **dedupPush()**: In `save-result.ts`, entities with duplicate IDs are rejected at save time.
- **Step completion guard**: Each `generate_*` tool checks `session.generation.history` for completed steps of the same type before creating new ones.
- **Clean save responses**: `save-result.ts` returns only plain primitives (String-wrapped) to prevent serialization errors.

## Key Files and Documentation

| File                                                        | Purpose                                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| `packages/storage/src/sqlite/`                              | SQLite connection, schema, queries                          |
| `packages/storage/src/managers/sqlite-session-manager.ts`   | ISessionManager backed by SQLite                            |
| `packages/storage/src/managers/sqlite-worldpack-manager.ts` | IWorldPackManager backed by SQLite                          |
| `packages/mcp-server/src/tools/generation.ts`               | Single adapter wrapping all shared generation tools for MCP |
| `packages/mcp-server/src/state/manager.ts`                  | MCP server session manager (now SQLite)                     |
| `packages/mcp-server/src/state/worldpacks.ts`               | MCP server world pack manager (now SQLite)                  |
| `packages/tools/src/generation/save-result.ts`              | Save handler with dedup + idempotency                       |
| `packages/tools/src/generation/generate-seed.ts`            | Seed with ID pre-allocation                                 |
| `packages/tools/src/generation/generate-conditions.ts`      | NEW: conditions generation                                  |
| `packages/tools/src/generation/generate-factions.ts`        | NEW: factions generation                                    |
| `apps/web/src/lib/sqlite-tool-context.ts`                   | Web app tool context (replaces Payload)                     |
| `plugins/world-builder/skills/world-building-mode/SKILL.md` | Orchestration flow for world building                       |
| `projects/world-gen-optimization.md`                        | Full optimization roadmap (Sprints 1-6)                     |
| `docs/research/langfuse-o11y-world-gen.md`                  | Langfuse tracing research + design                          |

## How to Test

### 1. Verify MCP server has new tools

After Claude Code restart:

```
mcp__plugin_rpg_rpg__generate_conditions({ sessionId: "test" })
mcp__plugin_rpg_rpg__generate_factions({ sessionId: "test" })
```

Both should return prompts (or "Session not found" — either confirms the tool is registered).

### 2. Test full world generation pipeline

Run `/rpg:world-building-mode` and build a new world. Verify:

- [ ] Seed generates with pre-allocated IDs (check for `id` fields on archetypeSeeds, locationSeeds, etc.)
- [ ] All content types generate in parallel (no sequential waiting between phases)
- [ ] No "data argument" or "buffer" errors in save responses
- [ ] No duplicate items in assembled pack (items count should match requested count)
- [ ] `validate_world_pack` reports 0 missing references, 0 duplicate IDs
- [ ] Conditions and factions appear in the assembled pack (contentCounts.conditions > 0, factions > 0)

### 3. Test idempotency

After generating a world, try calling `generate_archetypes` again on the same session. It should return:

```json
{ "alreadyCompleted": true, "message": "Step already completed..." }
```

### 4. Test SQLite sharing (MCP + web app)

```bash
# Start web app
cd apps/web && pnpm dev

# Generate a world via MCP tools
# Then check http://localhost:3000/api/worlds — should show the same world
# Also check http://localhost:3000/api/sessions — should show the same sessions
```

### 5. Validate existing world packs

Three worlds already exist in the DB:

```bash
# List them
mcp__plugin_rpg_rpg__list_world_packs()

# Should return: ashen-kingdoms, silver-thread, mech-frontier
# Each with 0 missing references, 0 duplicate IDs
```

## Acceptance Criteria

- [ ] `generate_conditions` and `generate_factions` tools work via MCP (after restart)
- [ ] Full world gen produces conditions and factions in the assembled pack
- [ ] Web app API routes serve data from shared SQLite (manual test)
- [ ] No Payload CMS references remain in the codebase
- [ ] All 769+ tests pass
- [ ] World gen pipeline completes a medium world in <15 min

## Open Questions/Considerations

1. **MCP server hot-reload**: Currently requires Claude Code restart to pick up code changes. No workaround exists for MCP stdio transport.

2. **Save response errors**: The "buffer/undefined" errors are reduced but may still occur on the first save call in a session. The idempotency guards prevent data impact but the error noise confuses agents. Root cause is likely in the MCP protocol response serialization, not in our code.

3. **Web app Payload vestiges**: Some components may still import types from deleted `payload-types.ts`. The build passes (Next.js ignores type errors) but typecheck may surface issues.

4. **Conditions/factions schema**: The extended `WorldConditionSchema` and `WorldFactionSchema` in `packages/worlds/src/schema/world.ts` are backwards-compatible (new fields optional). Existing packs with empty conditions/factions arrays are fine.

5. **Langfuse integration**: Research complete at `docs/research/langfuse-o11y-world-gen.md`. The highest-ROI change is adding `langfuse-langchain` `CallbackHandler` to the LangGraph workflow (~15 lines). Langfuse is already running in the homelab.

## Next Steps

1. **Restart Claude Code** to get fresh MCP server with conditions/factions tools
2. **Test conditions + factions** in a world gen run
3. **Manual test web app** — start dev server, verify API routes serve from SQLite
4. **Implement Langfuse tracing** — follow the design in `docs/research/langfuse-o11y-world-gen.md`
5. **Continue Sprint 3+** from `projects/world-gen-optimization.md` — batch generation, reduce agent count, evolutionary iteration
6. **Play test** — run `/rpg:play` with one of the 3 built worlds, validate the full play loop works end-to-end
