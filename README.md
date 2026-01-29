# RPG MCP

A Model Context Protocol (MCP) server for tabletop RPG game mechanics. Provides tools for dice rolling, character management, combat tracking, and session persistence.

Built for use with Claude Desktop and other MCP-compatible clients.

## Features

- **Dice Rolling** - Standard notation support (`2d6+3`, `d20`, `4d6`)
- **Character Management** - Create, update, and track characters with abilities, conditions, and gear
- **Combat System** - Initiative, attacks, damage, conditions, turn tracking
- **Session Persistence** - File-based storage with notes and search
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
│   ├── mcp-server/   # MCP server with tools and resources
│   ├── prompts/      # Agent prompts with Langfuse integration
│   └── worlds/       # World pack definitions
├── docs/             # Documentation
│   └── prompt-engineering/  # Prompt writing guides
└── data/             # Runtime session data (gitignored)
```

### Package Dependencies

```
@rpg-mcp/types
     ↑
@rpg-mcp/engine
     ↑
@rpg-mcp/mcp-server

@rpg-mcp/prompts (standalone)
@rpg-mcp/worlds (standalone)
```

## MCP Tools

### Dice
| Tool | Description |
|------|-------------|
| `roll_dice` | Roll any dice expression (e.g., `2d6+3`, `d20`) |
| `roll_test` | Perform ability/skill tests against difficulty |

### Characters
| Tool | Description |
|------|-------------|
| `create_character` | Create a new character |
| `get_character` | Get character details |
| `update_character` | Modify HP, conditions, flags, gear |
| `list_characters` | List all characters in session |
| `delete_character` | Remove a character |

### Sessions
| Tool | Description |
|------|-------------|
| `create_session` | Start a new game session |
| `get_session` | Get session details |
| `list_sessions` | List all sessions |
| `add_note` | Add timestamped session note |
| `search_notes` | Search notes by keyword/tags |
| `delete_session` | Delete a session |

### Combat
| Tool | Description |
|------|-------------|
| `start_combat` | Initialize combat with combatants |
| `roll_initiative` | Roll initiative and set turn order |
| `attack` | Perform an attack |
| `apply_damage` | Apply damage directly |
| `add_combat_condition` | Add condition to combatant |
| `next_turn` | Advance to next turn |
| `end_combat` | End combat with outcome |
| `get_combat_state` | Get current combat state |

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

### @rpg-mcp/mcp-server
MCP server implementation with:
- Tool handlers
- Resource providers
- Session persistence
- State management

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
World pack definitions and schemas.

## Documentation

| Document | Description |
|----------|-------------|
| [Quick Start](docs/quick-start.md) | Getting started guide |
| [Architecture Patterns](docs/architecture-patterns.md) | Design decisions |
| [Building MCP Servers](docs/building-mcp-servers.md) | MCP development guide |
| [Prompt Engineering](docs/prompt-engineering/) | Prompt writing and Langfuse guides |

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

## Development

### Adding a New Tool

1. Create tool in `packages/mcp-server/src/tools/`
2. Define input schema with Zod
3. Create handler function
4. Export `MCPToolEntry`
5. Add to tools array in module
6. Re-export from `tools/index.ts`

### Adding a New Prompt

1. Create markdown in `packages/prompts/src/raw/<category>/`
2. Update `FILE_MAP` in `langfuse-executor.ts`
3. Add to `generated/prompt-names.ts`
4. Add types to `types.ts`
5. Upload to Langfuse (optional)

See [Prompt Engineering docs](docs/prompt-engineering/) for details.

## License

MIT
