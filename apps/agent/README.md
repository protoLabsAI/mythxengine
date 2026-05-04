# World Gen Agent Server

LangGraph server hosting the deterministic world-generation workflow.

> **Note.** This server used to host an `rpgAgent` graph that backed
> in-game chat via CopilotKit. That agent was removed when chat moved
> off LangGraph onto Vercel AI SDK's `streamText` path. See
> [`docs/dev/langgraph/chat-architecture.md`](../../docs/dev/langgraph/chat-architecture.md)
> for the current chat architecture. The server now runs only the
> world-gen workflow.

## Quick Start

```bash
# Install dependencies (from monorepo root)
pnpm install

# Build all packages
pnpm build

# Start the agent server
cd apps/agent && pnpm dev
```

The server runs at `http://localhost:8123` by default.

## Registered Agents

| Agent           | Graph ID        | Purpose                                                   |
| --------------- | --------------- | --------------------------------------------------------- |
| World Gen Agent | `worldGenAgent` | Deterministic world-generation workflow (parallel Send()) |

## Architecture

```
apps/agent/
├── src/
│   ├── world-gen.ts       # Re-exports the workflow from @mythxengine/agents
│   ├── storage.ts         # Shared session/world pack managers
│   └── http-storage.ts    # HTTP-backed storage adapter (used by some routes)
├── langgraph.json         # Agent registration
├── .env                   # Environment variables
└── data/                  # Runtime data (gitignored)
```

### Request Flow

```
Frontend → /api/chat/world-gen or /api/generate/run
    │
    ▼
LangGraph Server (localhost:8123)
    │
    └── worldGenAgent
          └── packages/agents/src/graph/world-gen-workflow.ts
                ├── parallel Send() to per-domain content generators
                └── aggregates into a compiled world pack
```

## Configuration

### langgraph.json

```json
{
  "node_version": "20",
  "graphs": {
    "worldGenAgent": "./src/world-gen.ts:graph"
  },
  "dependencies": [
    ".",
    "../../packages/agents",
    "../../packages/mcp-server",
    "../../packages/tools",
    "../../packages/types",
    "../../packages/engine",
    "../../packages/prompts"
  ],
  "env": ".env"
}
```

### Environment Variables

Create `.env` from `.env.example`:

```bash
# Required for LLM calls
ANTHROPIC_API_KEY=sk-ant-...

# Optional: LangSmith tracing
LANGSMITH_API_KEY=ls-...
LANGSMITH_TRACING=true

# Optional: Langfuse prompt management
LANGFUSE_PUBLIC_KEY=...
LANGFUSE_SECRET_KEY=...

# Data directory (default: ./data)
RPG_MCP_DATA_DIR=./data
```

## Adding a New Orchestration Agent

See [Creating Orchestration Agents](../../docs/dev/langgraph/creating-orchestration-agents.md) for the full pattern.

Quick steps:

1. Create the workflow in `packages/agents/src/graph/my-workflow.ts`
2. Export from `packages/agents/src/graph/index.ts`
3. Create the entry point `apps/agent/src/my-agent.ts`
4. Register in `langgraph.json`
5. Build and restart

## API

### Stream Runs (SSE)

```bash
POST /runs/stream
Content-Type: application/json

{
  "assistant_id": "worldGenAgent",
  "input": { ... },
  "config": { "configurable": { "thread_id": "..." } }
}
```

### Server Info

```bash
GET /info
```

Returns registered graphs + server configuration.

## Development

### Rebuild After Changes

```bash
# From monorepo root
pnpm build

# Or just the agents package
cd packages/agents && pnpm build
```

### View Logs

Logs appear in the terminal running `pnpm dev`. Useful prefixes:

- `[worldGenWorkflow]` — workflow orchestration
- `[contentGenerator]` — per-domain LLM calls

### Debug Graph State

```bash
# Check what graphs are registered
curl http://localhost:8123/info
```

## Storage

Data is stored in `./data/` (or `RPG_MCP_DATA_DIR`):

```
data/
├── <session-id>.session.json   # Game sessions (used by some chat routes)
└── worlds/
    └── <pack-id>.world.json    # World packs
```

The `sessionManager` and `worldPackManager` in `storage.ts` implement the `ISessionManager` and `IWorldPackManager` interfaces from `@mythxengine/types`.

## Troubleshooting

| Symptom                         | Likely cause / fix                                          |
| ------------------------------- | ----------------------------------------------------------- |
| "Assistant not found"           | `assistant_id` doesn't match a key in `langgraph.json`      |
| Build errors in packages/agents | Run `pnpm build` from the monorepo root to rebuild in order |
| Port already in use             | Server defaults to 8123. Set `PORT` env to change.          |
| Session not found               | Check `RPG_MCP_DATA_DIR` and that the directory exists      |
