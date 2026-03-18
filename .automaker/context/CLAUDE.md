# MythX Engine — Agent Context

This file is injected into worktree agent prompts. It provides the essential project context every agent needs to work correctly.

## Project Overview

RPG MCP Server — a Model Context Protocol server for tabletop RPG game mechanics. Monorepo with packages for types, engine, tools, MCP server, prompts, and worlds.

## Commands

```bash
pnpm install          # Install dependencies
pnpm build            # Build all packages
pnpm tsgo --noEmit    # Fast type checking (preferred over tsc)
pnpm test             # Run tests
pnpm clean            # Clean build artifacts
```

**CRITICAL: Always use `pnpm`, never `npm` or `npx`.**

## Architecture

Strict dependency hierarchy — never violate:

```
@rpg-mcp/types → @rpg-mcp/engine → @rpg-mcp/tools → @rpg-mcp/mcp-server
```

- **types** — Zod schemas, shared interfaces, outcome helpers (`getGMMoves`)
- **engine** — Pure game mechanics only. No I/O. No runtime function calls from types.
- **tools** — Business logic. Calls engine for mechanics, derives GM moves from types.
- **mcp-server** — MCP adapter layer over shared tools.

## TypeScript Rules

- **Never use `any`** — use proper types. If missing, add them to the source package.
- Full strict mode. Zod validation at system boundaries.
- Type check with `pnpm tsgo --noEmit` (not `tsc`).

## Adding a Shared Tool

```typescript
// packages/tools/src/<domain>/<tool-name>.ts
import { z } from "zod";
import { defineSharedTool } from "../helpers.js";

export const MyInputSchema = z.object({ ... });

export const myTool = defineSharedTool({
  name: "my_tool",
  description: "...",
  inputSchema: MyInputSchema,
  handler: async (input, ctx) => { ... },
});
```

Then export from domain `index.ts` → `packages/tools/src/index.ts`. The MCP adapter picks it up automatically via `toMCPTools()`.

## Git Conventions

- Branch from `main`. PR targets `main`. No `dev` or `staging` branch.
- Squash merge strategy.
- Never commit: `.claude/worktrees/`, `.automaker/features/`, `.automaker/settings.json`, `.env`

## Key File Locations

```
packages/types/src/          # Core types and Zod schemas
packages/engine/src/         # Pure game mechanics
packages/tools/src/          # Shared transport-agnostic tools
packages/mcp-server/src/     # MCP server and adapters
plugins/                     # Claude Code plugins (skills, subagents)
.automaker/context/          # Context files injected into agent prompts
data/                        # Runtime data (gitignored)
```

## Todo.md Attention Pattern

For long-running tasks, agents MUST maintain a `todo.md` file at the worktree root to track progress. This keeps objectives in recent attention as conversation history grows.

**Update `todo.md` at these checkpoints:**
- After completing each major phase
- Before launching parallel subagents
- After receiving subagent results
- When blocked or changing approach

**Format:**
```markdown
# Task: <feature-title>

## Completed
- [x] Phase 1: ...
- [x] Phase 2: ...

## In Progress
- [ ] Phase 3: ... (currently working on X)

## Remaining
- [ ] Phase 4: ...
- [ ] Phase 5: ...

## Notes
- Any blockers, decisions, or deviations from plan
```

**Re-read `todo.md` at the start of each new response** to stay oriented throughout long sessions.
