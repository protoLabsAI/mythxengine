# RPG World Builder Plugin

A Claude Code plugin for interactive RPG gameplay with parallel world building.

## Overview

This plugin provides the `/play` command which handles the complete RPG experience:
- Session management (start new or resume existing games)
- World generation with parallel content creation
- Character creation from generated archetypes
- Game Master-driven gameplay with dice mechanics

## Installation

1. Ensure the RPG MCP server is configured in your Claude Code settings
2. Launch Claude Code with the plugin:
   ```bash
   claude --plugin-dir /Users/kj/dev/rpg-mcp/plugins/world-builder
   ```

## Usage

```
/rpg:play
```

Or simply tell Claude "let's play a game" and it will guide you through the flow.

## Game Flow

```
/play
   ↓
┌─────────────────────────────────┐
│  Session Selection              │
│  • Resume: <existing-game>      │
│  • Start New Game               │
└─────────────────────────────────┘
   ↓ (if new)
┌─────────────────────────────────┐
│  World Concept                  │
│  Pick a genre or describe your  │
│  own world idea                 │
└─────────────────────────────────┘
   ↓
┌─────────────────────────────────┐
│  World Generation               │
│  7 parallel content generators  │
│  create the complete world      │
└─────────────────────────────────┘
   ↓
┌─────────────────────────────────┐
│  Character Creation             │
│  Choose from generated          │
│  archetypes, name your hero     │
└─────────────────────────────────┘
   ↓
┌─────────────────────────────────┐
│  Gameplay Loop                  │
│  GM narrates scenes             │
│  You decide actions             │
│  Dice determine outcomes        │
└─────────────────────────────────┘
```

## Architecture

### Plugin Structure

```
plugins/world-builder/
├── .claude-plugin/
│   └── plugin.json              # Plugin manifest
├── commands/
│   ├── play.md                  # Main /play command (user-invoked)
│   └── generate-books.md        # Generate print-ready books
├── agents/
│   ├── content-generator.md     # Parallel content generation worker
│   ├── book-generator.md        # Generate formatted book content
│   ├── gm-researcher.md         # GM research agent (full access)
│   └── player-researcher.md     # Player research agent (no spoilers)
└── README.md

# Generated books are saved to data/ directory (not in plugin):
data/
├── rules/                       # Cached core rulebook (shared)
│   ├── core-rules.txt
│   ├── quick-reference.txt
│   └── character-sheet.txt
└── books/<pack-id>/             # World-specific books
    ├── gm-book.txt
    ├── player-book.txt
    ├── bestiary.txt
    ├── campaign-setting.txt
    └── appendices/
        ├── items.txt
        ├── conditions.txt
        └── encounters.txt
```

### Content Generation

During world creation, 7 subagents run simultaneously:

| Content Type | Description |
|-------------|-------------|
| Archetypes | Playable character classes |
| Monsters | Creatures and enemies |
| Items | Weapons, armor, consumables |
| Encounters | Combat, social, and event encounters |
| Locations | Places to explore |
| NPCs | Non-player characters |
| Narrative | Plot hooks and story guidance |

### Gameplay Mechanics

The Game Master uses RPG MCP tools for:
- **Skill tests**: `roll_test` with difficulty levels (EASY/STANDARD/HARD/EXTREME)
- **Combat**: Full turn-based system with initiative, attacks, and conditions
- **Character state**: HP tracking, conditions, gear management
- **Session notes**: Tagged notes for plot, NPCs, locations, and decisions

## Requirements

- Claude Code with plugin support
- RPG MCP server configured with `mcp__rpg__*` tools available

## World Tiers

World generation uses "medium" tier by default:
- 4 archetypes
- 6 locations
- Standard monster/item/encounter counts

## Session Persistence

Games are automatically saved. Resume any time by running `/play` and selecting your session.

## Customization

### Model Selection

Content generators use Sonnet by default. Edit `agents/content-generator.md` to change to Haiku for faster/cheaper generation.

## Book Generation

Generate print-ready books from any world pack using `/generate-books`:

```
/generate-books <world-pack-id>
```

### Output Files

Books are saved to the data directory (`data/` by default, configurable via `RPG_MCP_DATA_DIR`):

| Directory | Contents |
|-----------|----------|
| `data/rules/` | Shared core rulebook, quick reference, character sheet |
| `data/books/<pack-id>/` | World-specific GM book, player book, bestiary, setting |
| `data/books/<pack-id>/appendices/` | Items, conditions, encounters reference |

### Book Types

| Book | Audience | Contents |
|------|----------|----------|
| **Core Rulebook** | All | d20 system, abilities, combat, character creation |
| **GM Book** | GM only | Situations, NPC secrets, encounter tables, running tips |
| **Player Book** | Players | Archetypes, known locations/NPCs, equipment (no spoilers) |
| **Bestiary** | GM | All monsters by threat tier with full stats |
| **Campaign Setting** | All | World lore, geography, factions, cultures |
| **Appendices** | Varies | Items catalog, conditions reference, encounter tables |

### Text Format

All books use plain text optimized for zine printing:
- `===` for major section headers
- `---` for subsection headers
- `*text*` for emphasis
- 50-character max line width
- `<<<PAGE>>>` for page breaks

### Automatic Generation

Books are optionally generated after world creation during `/play`. They run in background subagents so gameplay can start immediately.
