# RPG MCP

A Model Context Protocol (MCP) server for tabletop RPG game mechanics. Provides tools for dice rolling, character management, combat tracking, world generation, session persistence, and runtime GM support.

Built for use with Claude Desktop and other MCP-compatible clients.

## Features

- **Dice Rolling** - Standard notation support (`2d6+3`, `d20`, `4d6`)
- **Character Management** - Create, update, and track characters with abilities, conditions, and gear
- **Combat System** - Initiative, attacks, damage, conditions, turn tracking
- **World Generation** - Create complete worlds with archetypes, monsters, NPCs, locations
- **Session Persistence** - File-based storage with notes and search
- **Multi-Player Support** - Human and AI players with turn coordination
- **Runtime GM Tools** - Clocks, leads, relationships, pacing, investigations
- **Deterministic RNG** - Seeded random generation for reproducible outcomes
- **Agent Prompts** - Langfuse-integrated prompts for GM and World Creator agents

## Quick Start

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test
```

### Claude Desktop Configuration

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "rpg": {
      "command": "node",
      "args": ["/path/to/rpg-mcp/packages/mcp-server/dist/index.js"]
    }
  }
}
```

## Architecture

```
rpg-mcp/
├── packages/
│   ├── types/        # Core type definitions (Zod schemas)
│   ├── engine/       # Pure game mechanics (dice, combat, RNG)
│   ├── tools/        # Transport-agnostic shared tools
│   ├── mcp-server/   # MCP server with tools and resources
│   ├── prompts/      # Agent prompts with Langfuse integration
│   └── worlds/       # World pack schemas and definitions
├── plugins/          # Claude Code plugins (skills, subagents)
├── docs/             # Documentation
├── projects/         # Project tracking
├── handoffs/         # Session handoff documents
└── data/             # Runtime session data (gitignored)
```

### Package Dependencies

```
@rpg-mcp/types          (zod only)
     ↑
@rpg-mcp/engine         (depends on types)
     ↑
@rpg-mcp/tools          (depends on types, engine)
     ↑
@rpg-mcp/mcp-server     (depends on tools, types, engine, worlds)

@rpg-mcp/prompts        (standalone, Langfuse integration)
@rpg-mcp/worlds         (depends on types)
```

## MCP Tools (~80 tools)

### Core Gameplay

| Category | Tools | Description |
|----------|-------|-------------|
| Dice | 2 | `roll_dice`, `roll_test` |
| Characters | 5 | CRUD operations, HP, conditions, gear |
| Sessions | 6 | Session management, notes, search |
| Combat | 8 | Initiative, attacks, damage, turns |
| Time | 5 | Game time, deadlines, countdowns |

### Multi-Player

| Category | Tools | Description |
|----------|-------|-------------|
| Players | 6 | Human/AI players, character assignment |
| Turns | 8 | Turn coordination, input handling |

### World Building

| Category | Tools | Description |
|----------|-------|-------------|
| Generation | 8 | World seed, archetypes, monsters, NPCs, locations |
| Expansion | 4 | Detail expansion for locations, NPCs, monsters |
| World Packs | 18 | Assembly, validation, export, tiered access |

### Runtime GM Support

| Category | Tools | Description |
|----------|-------|-------------|
| Clocks | 6 | Situation countdowns, stage triggers |
| Leads | 5 | Clue discovery, Three Clue Rule support |
| Relationships | 5 | NPC attitude tracking, history |
| GM Guidance | 1 | Contextual advice (5 modes) |
| Scene Framing | 3 | Pacing analysis, transitions |
| Encounters | 3 | On-demand generation, scaling |
| Investigation | 8 | Evidence, hypotheses, null results |
| Portable Clues | 5 | Flexible revelation delivery |
| Engagement | 4 | Personalization, treasure, mystery hooks |

## MCP Resources

| URI Pattern | Description |
|-------------|-------------|
| `rpg://sessions` | List all sessions |
| `rpg://session/:id` | Full session data |
| `rpg://session/:id/character/:charId` | Character data |

## Packages

### @rpg-mcp/types
Core type definitions using Zod schemas. Zero runtime dependencies.

### @rpg-mcp/engine
Pure game mechanics implementation:
- Seeded RNG (Mulberry32)
- Dice parsing and rolling
- Combat resolution
- Character state management

### @rpg-mcp/tools
Transport-agnostic shared tool definitions:
- Zod schemas as single source of truth
- MCP and LangGraph adapters
- EventBus for real-time sync (optional)
- Context injection for storage abstraction

### @rpg-mcp/mcp-server
MCP server implementation with:
- Tool handlers (~80 tools)
- Resource providers
- Session persistence
- State management
- World pack management

### @rpg-mcp/prompts
Agent prompt templates with:
- Langfuse integration for production tracking
- Local markdown fallback for development
- Type-safe prompt names
- Variable injection

Available prompts:
- `RPG MCP World Creator System` - Generate game worlds
- `RPG MCP Seed Review` - Validate campaign seeds
- `RPG MCP Game Master System` - Run game sessions
- `RPG MCP Action Resolution` - Resolve player actions
- `RPG MCP Combat Narration` - Narrate combat
- `RPG MCP Tone Guide` - Narrative voice reference

### @rpg-mcp/worlds
World pack definitions and schemas:
- Archetypes, monsters, NPCs, locations
- Items, encounters, conditions
- Situations and arcs (node-based design)
- Factions

## Documentation

| Document | Description |
|----------|-------------|
| [CLAUDE.md](CLAUDE.md) | Full tool reference |
| [Architecture Patterns](docs/architecture-patterns.md) | Design decisions |
| [Prompt Engineering](docs/prompt-engineering/) | Prompt writing guides |

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `RPG_MCP_DATA_DIR` | Session data directory | `./data` |
| `LANGFUSE_PUBLIC_KEY` | Langfuse public key | (optional) |
| `LANGFUSE_SECRET_KEY` | Langfuse secret key | (optional) |
| `LANGFUSE_BASE_URL` | Langfuse API URL | `https://cloud.langfuse.com` |

## Design Principles

1. **Deterministic Engine** - Seeded RNG ensures same inputs produce same outputs
2. **Pure Game Logic** - Engine has no I/O, fully unit testable
3. **File-based Persistence** - Simple JSON storage, easy to inspect and backup
4. **Type Safety** - Full TypeScript with Zod validation at boundaries
5. **Graceful Degradation** - Prompts work without Langfuse via local fallback
6. **Tiered Access** - World packs via summary (~15KB) or full, with lookup tools
7. **Alexandrian Principles** - Three Clue Rule, fail forward, node-based design

## Dependency Versioning

Dependencies use caret ranges (^) for version pinning to allow patch and minor updates while maintaining compatibility.

## Development

### Adding a Shared Tool (Recommended)

1. Create tool in `packages/tools/src/<domain>/`
2. Define input schema with Zod
3. Use `defineSharedTool()` helper
4. Export from domain `index.ts`
5. Re-export from `packages/tools/src/index.ts`
6. MCP adapter automatically converts Zod → JSON Schema

```typescript
// packages/tools/src/dice/roll-dice.ts
export const rollDiceTool = defineSharedTool({
  name: "roll_dice",
  description: "Roll dice using standard notation",
  inputSchema: z.object({
    expression: z.string().describe("e.g., '2d6+3'"),
    sessionId: z.string().optional(),
  }),
  handler: async (input, ctx) => {
    // Access ctx.sessions, ctx.worldPacks, ctx.eventBus
    return { total: 7 };
  },
});
```

### Adding a Legacy MCP Tool

1. Create tool in `packages/mcp-server/src/tools/`
2. Define input schema with Zod and JSON Schema (manually synced)
3. Create handler function
4. Export `MCPToolEntry`
5. Add to tools array in module

### Adding a New Prompt

1. Create markdown in `packages/prompts/src/raw/<category>/`
2. Update `FILE_MAP` in `langfuse-executor.ts`
3. Add to `generated/prompt-names.ts`
4. Add types to `types.ts`
5. Upload to Langfuse (optional)

See [Prompt Engineering docs](docs/prompt-engineering/) for details.

## License

MIT
