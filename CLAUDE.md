# RPG MCP Server

A Model Context Protocol server for tabletop RPG game mechanics. Provides tools for dice rolling, character management, combat tracking, and session persistence.

## Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test

# Clean build artifacts
pnpm clean

# Start the MCP server
node packages/mcp-server/dist/index.js
```

## Architecture

### Monorepo Structure

```
rpg-mcp/
├── packages/
│   ├── types/           # Core type definitions (zero deps except zod)
│   ├── engine/          # Pure game mechanics (RNG, dice, combat)
│   └── mcp-server/      # MCP server with tools and state
├── data/                # Runtime session data (gitignored)
├── turbo.json           # Build orchestration
└── pnpm-workspace.yaml
```

### Package Dependencies

```
@rpg-mcp/types          (zod only)
     ↑
@rpg-mcp/engine         (depends on types)
     ↑
@rpg-mcp/mcp-server     (depends on types, engine, @modelcontextprotocol/sdk)
```

## MCP Tools

### Dice Tools
- `roll_dice` - Roll any dice expression (e.g., "2d6+3", "d20")
- `roll_test` - Perform skill/ability tests against difficulty

### Character Tools
- `create_character` - Create a new character
- `get_character` - Get character details
- `update_character` - Modify HP, conditions, flags, gear
- `list_characters` - List all characters in session
- `delete_character` - Remove a character

### Session Tools
- `create_session` - Start a new game session
- `get_session` - Get session details
- `list_sessions` - List all sessions
- `add_note` - Add timestamped session note
- `search_notes` - Search notes by keyword/tags
- `delete_session` - Delete a session

### Combat Tools
- `start_combat` - Initialize combat with combatants
- `roll_initiative` - Roll initiative and set turn order
- `attack` - Perform an attack
- `apply_damage` - Apply damage directly
- `add_combat_condition` - Add condition to combatant
- `next_turn` - Advance to next turn
- `end_combat` - End combat with outcome
- `get_combat_state` - Get current combat state

## MCP Resources

- `rpg://sessions` - List all sessions
- `rpg://session/:id` - Full session data
- `rpg://session/:id/character/:charId` - Character data

## Claude Desktop Configuration

Add to `~/Library/Application Support/Claude/claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "rpg": {
      "command": "node",
      "args": ["/Users/kj/dev/rpg-mcp/packages/mcp-server/dist/index.js"]
    }
  }
}
```

## Environment Variables

- `RPG_MCP_DATA_DIR` - Directory for session files (default: `./data`)

## Key Design Principles

1. **Deterministic Engine** - All mechanics use seeded RNG (Mulberry32). Same seed + actions = same outcome.

2. **Pure Game Logic** - Engine package has no I/O, fully testable.

3. **File-based Persistence** - Sessions stored as JSON files for simplicity.

4. **Type Safety** - Full TypeScript with Zod validation at boundaries.

## Development

### Adding a New Tool

1. Create tool in `packages/mcp-server/src/tools/`
2. Define input schema with Zod
3. Create handler function
4. Export MCPToolEntry
5. Add to tools array in module
6. Re-export from `tools/index.ts`

### Engine Extensions

Engine code in `packages/engine/src/` should:
- Have no external dependencies except types
- Be pure functions (state in, state out)
- Use the RNG interface for randomness
- Be fully unit testable
