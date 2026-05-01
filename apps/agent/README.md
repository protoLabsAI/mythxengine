# RPG Agent Server

LangGraph server hosting orchestration agents for the RPG MCP system.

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

| Agent           | Graph ID        | Purpose                               |
| --------------- | --------------- | ------------------------------------- |
| RPG Deep Agent  | `rpgAgent`      | Main gameplay GM agent with 80+ tools |
| World Gen Agent | `worldGenAgent` | World generation orchestration        |

## Architecture

```
apps/agent/
├── src/
│   ├── agent.ts       # RPG Deep Agent entry point
│   ├── world-gen.ts   # World Gen Agent entry point
│   └── storage.ts     # Shared session/world pack managers
├── langgraph.json     # Agent registration
├── .env               # Environment variables
└── data/              # Runtime data (gitignored)
```

### Request Flow

```
Frontend → /api/copilotkit or /api/generate
    │
    ▼
LangGraph Server (localhost:8123)
    │
    ├── rpgAgent (gameplay)
    │     └── packages/agents/src/graph/builder.ts
    │
    └── worldGenAgent (world generation)
          └── packages/agents/src/graph/world-gen-workflow.ts
```

## Configuration

### langgraph.json

Registers agents with the LangGraph server:

```json
{
  "node_version": "20",
  "graphs": {
    "rpgAgent": "./src/agent.ts:graph",
    "worldGenAgent": "./src/world-gen.ts:graph"
  },
  "dependencies": [
    ".",
    "../../packages/agents",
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

## Adding a New Agent

See [Creating Orchestration Agents](../../docs/dev/langgraph/creating-orchestration-agents.md) for the full pattern.

Quick steps:

1. Create workflow in `packages/agents/src/graph/my-agent-workflow.ts`
2. Export from `packages/agents/src/graph/index.ts`
3. Create entry point `apps/agent/src/my-agent.ts`
4. Register in `langgraph.json`
5. Build and restart

## API Endpoints

### Stream Runs (SSE)

```bash
POST /runs/stream
Content-Type: application/json

{
  "assistant_id": "rpgAgent",
  "input": {
    "messages": [{ "role": "user", "content": "Roll for initiative" }]
  },
  "config": {
    "configurable": {
      "thread_id": "session-uuid"
    }
  }
}
```

### Server Info

```bash
GET /info
```

Returns registered graphs and server configuration.

## Development

### Rebuild After Changes

```bash
# From monorepo root
pnpm build

# Or just the agents package
cd packages/agents && pnpm build
```

### View Logs

Logs appear in the terminal running `pnpm dev`. Key prefixes:

- `[createAgentForSession]` - Agent creation
- `[initializeNode]` - Session initialization
- `[rpgAgentNode]` - Message processing
- `[worldGenAgentNode]` - World generation

### Debug Graph State

```bash
# Check what graphs are registered
curl http://localhost:8123/info
```

## Storage

Data is stored in `./data/` (or `RPG_MCP_DATA_DIR`):

```
data/
├── <session-id>.session.json   # Game sessions
└── worlds/
    └── <pack-id>.world.json    # World packs
```

The `sessionManager` and `worldPackManager` in `storage.ts` implement the `ISessionManager` and `IWorldPackManager` interfaces from `@mythxengine/types`.

## Troubleshooting

### "Assistant not found"

The `assistant_id` in the API call doesn't match a key in `langgraph.json`.

### Build Errors in packages/agents

Run `pnpm build` from the monorepo root to rebuild dependencies in order.

### Port Already in Use

The server defaults to port 8123. Set `PORT` environment variable to change.

### Session Not Found

Check that `RPG_MCP_DATA_DIR` is set correctly and the directory exists.
