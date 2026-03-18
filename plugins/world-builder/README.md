# RPG World Builder Plugin

A Claude Code plugin for interactive RPG gameplay with parallel world building, GM-driven combat, exploration, and world expansion tools.

## Overview

This plugin provides skills and agents for the complete RPG experience:
- Session management (start new or resume existing games)
- World generation with parallel content creation
- Character creation from generated archetypes
- Game Master-driven gameplay with dice mechanics
- Book generation for print-ready zine output
- World augmentation and expansion tools

## Installation

1. Ensure the RPG MCP server is configured in your Claude Code settings
2. Launch Claude Code with the plugin:
   ```bash
   claude --plugin-dir /path/to/plugins/world-builder
   ```

## Configuration

The plugin ships with a `settings.json` file that controls which models are used for each agent:

```json
{
  "defaultAgent": { "model": "claude-sonnet-4-6" },
  "contentGenerator": { "model": "claude-sonnet-4-6" },
  "bookGenerator": { "model": "claude-sonnet-4-6" },
  "playerResearcher": { "model": "claude-haiku-4-5-20251001" }
}
```

Edit `settings.json` to switch models. Use `claude-haiku-4-5-20251001` for faster/cheaper content generation.

## Skills

Skills are user-invocable commands. Trigger with `/rpg:<skill-name>` or by describing your intent.

| Skill | Command | Description |
|-------|---------|-------------|
| **play** | `/rpg:play` | Start or resume a full RPG session. Handles session selection, world generation, character creation, and GM-driven gameplay loop. |
| **generate-books** | `/rpg:generate-books` | Generate print-ready zine books from an existing world pack (GM book, player book, bestiary, campaign setting, appendices). |
| **combat-mode** | `/rpg:combat-mode` | Enter structured combat mode with initiative, turns, attacks, and conditions. |
| **exploration-mode** | `/rpg:exploration-mode` | Enter exploration mode for scene-by-scene travel, discovery, and investigation. |
| **augment-world** | `/rpg:augment-world` | Add new content to an existing world pack (new locations, NPCs, monsters, items, encounters). |
| **situation-generator** | `/rpg:situation-generator` | Generate Alexandrian node-based situations with clues, leads, and three-clue-rule support. |
| **npc-expansion** | `/rpg:npc-expansion` | Expand an NPC with full backstory, secrets, relationships, and dialogue hooks. |
| **roleplay-npc** | `/rpg:roleplay-npc` | Enter deep NPC roleplay mode — Claude embodies a specific NPC with full personality and knowledge limits. |

## Agents

Agents are subagent workers launched by skills. Reference as `rpg:<agent-name>`.

| Agent | File | Description |
|-------|------|-------------|
| **content-generator** | `agents/content-generator.md` | Parallel world content generation worker. Generates one content type (archetypes, monsters, items, encounters, locations, NPCs, or narrative) and saves to world pack. |
| **book-generator** | `agents/book-generator.md` | Generates a single formatted book (GM book, player book, bestiary, etc.) in plain text zine format. |
| **player-researcher** | `agents/player-researcher.md` | Player-safe world lookups with no GM spoilers. Answers questions about known locations, NPCs, and lore. |
| **ai-player** | `agents/ai-player.md` | Autonomous AI player that takes character turns in multi-player sessions. Makes decisions based on character personality and world context. |
| **deep-roleplay** | `agents/deep-roleplay.md` | Extended NPC embodiment agent for complex social encounters, negotiations, and dramatic scenes. |

## Hooks

This plugin does not define any Claude Code hooks.

## Plugin Structure

```
plugins/world-builder/
├── .claude-plugin/
│   └── plugin.json              # Plugin manifest (name, version, description)
├── settings.json                # Default agent and model configuration
├── agents/
│   ├── ai-player.md             # Autonomous AI player agent
│   ├── book-generator.md        # Print-ready book generator
│   ├── content-generator.md     # Parallel world content worker
│   ├── deep-roleplay.md         # Extended NPC embodiment agent
│   └── player-researcher.md     # Player-safe world lookup agent
├── skills/
│   ├── play                     # Main play skill (session + gameplay loop)
│   ├── generate-books           # World pack → zine books
│   ├── combat-mode              # Structured combat skill
│   ├── exploration-mode         # Exploration and discovery skill
│   ├── augment-world            # World expansion skill
│   ├── situation-generator.md   # Node-based situation generator
│   ├── npc-expansion.md         # NPC detail expansion
│   └── roleplay-npc.md          # NPC embodiment skill
├── source/
│   ├── rules/                   # Core rulebook source files
│   └── worlds/                  # World pack schema and examples
└── README.md
```

## Game Flow

```
/rpg:play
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

## Content Generation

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

## Book Generation

Generate print-ready books from any world pack:

```
/rpg:generate-books <world-pack-id>
```

Books are saved to `data/` (configurable via `RPG_MCP_DATA_DIR`):

| Directory | Contents |
|-----------|----------|
| `data/rules/` | Core rulebook, quick reference, character sheet |
| `data/books/<pack-id>/` | GM book, player book, bestiary, campaign setting |
| `data/books/<pack-id>/appendices/` | Items, conditions, encounters reference |

All books use plain text zine format (50-char max width, `===` headers, `<<<PAGE>>>` breaks).

## Requirements

- Claude Code with plugin support
- RPG MCP server configured with `mcp__rpg__*` tools available

## Session Persistence

Games are automatically saved. Resume any time by running `/rpg:play` and selecting your session.
