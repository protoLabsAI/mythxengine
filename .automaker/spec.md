# MythxEngine

A tabletop RPG game engine delivered as a web app, desktop app (Electron), and MCP server. Players interact through a chat-first interface powered by CopilotKit, with an AI game master driving narrative, combat, and world simulation.

## Architecture

### Monorepo (pnpm + Turborepo)

```
apps/
  web/              — Next.js 15 web app (Payload CMS, WebSocket, CopilotKit chat)
  desktop/          — Electron wrapper (spawns Next.js server, SQLite DB)
packages/
  types/            — Core type definitions (zod only)
  engine/           — Pure game mechanics (seeded RNG, dice, combat, deterministic)
  tools/            — Transport-agnostic shared tools (used by MCP + web)
  mcp-server/       — MCP server (116 tools, stdio transport)
  prompts/          — Agent prompts with Langfuse integration
  worlds/           — World pack schemas and definitions
```

### Dependency Hierarchy (strict)

```
types → engine → tools → mcp-server
                       → web (via API routes)
```

- **types**: Zod schemas, type definitions, zero runtime deps
- **engine**: Pure functions, seeded RNG (Mulberry32), no I/O
- **tools**: Business logic, GM support, `defineSharedTool()` pattern
- **mcp-server**: `toMCPTools()` adapter over shared tools

### Primary UI Surface

CopilotChat is the game interface (center of SoloView). All game events render inline via **display actions** (dice rolls, combat results, scene images, etc.) and **interactive actions** (dialogue, shop, combat choices) that block the agent until the player responds.

No stages, no interrupts — everything flows through the chat.

### Key Patterns

- **Five-tier outcomes**: critical_success / success / partial / failure / critical_failure
- **Position & Effect**: controlled/risky/desperate × limited/standard/great
- **FitD stress mechanics**: push, resist, flashback, recover
- **Alexandrian GM tools**: Three Clue Rule, node-based situations, portable clues
- **Deterministic engine**: Same seed + actions = same outcome (Mulberry32 RNG)
- **File-based persistence**: Sessions as JSON files in `data/`

### Desktop App

Electron main process spawns Next.js server on dynamic port. SQLite via `@payloadcms/db-sqlite`. Config persisted to `userData/config.json`. First-run setup window for API keys.

## Tech Stack

- **Runtime**: Node.js 22, TypeScript (strict), pnpm workspaces
- **Web**: Next.js 15, React 19, Payload CMS 3.77, CopilotKit, Tailwind CSS, shadcn/ui
- **Desktop**: Electron, electron-builder, Vite
- **Engine**: Pure TypeScript, Zod validation at boundaries
- **Build**: Turborepo, tsgo for fast type checking
- **MCP**: @modelcontextprotocol/sdk

## Build Commands

```bash
pnpm install          # Install deps
pnpm build            # Build all (turbo, 19 tasks)
pnpm test             # Run tests (25 tasks)
pnpm tsgo --noEmit    # Fast type check
pnpm clean            # Clean build artifacts
```

## Environment

- `RPG_MCP_DATA_DIR` — Runtime data directory (default: ./data)
- `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` — Optional observability
- SQLite DB for desktop; Payload CMS collections for web
