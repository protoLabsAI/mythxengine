# Automaker Claude Plugin

Claude Code plugin for managing Automaker's Kanban board, AI agents, and feature orchestration.

## Installation

1. Build the MCP server (if not already built):

   ```bash
   cd packages/mcp-server
   npm run build
   ```

2. Symlink the plugin to Claude's plugins directory:

   ```bash
   ln -s /path/to/automaker/plugins/automaker ~/.claude/plugins/automaker
   ```

3. Restart Claude Code

## Requirements

- Automaker server must be running (`npm run dev` from automaker root)
- Default API URL: `http://localhost:3008`

## Skills

Skills are user-invocable commands. Trigger with `/automaker:<skill-name>` or by describing your intent.

| Skill | Command | Description |
|-------|---------|-------------|
| **board** | `/automaker:board` | View and manage the Kanban board. Show overview, feature details, or review agent output. |
| **auto-mode** | `/automaker:auto-mode` | Control autonomous feature processing. Start, stop, or check status of auto-mode. |
| **orchestrate** | `/automaker:orchestrate` | Manage feature dependencies and execution order. View dependency graph and set execution sequences. |
| **context** | `/automaker:context` | Manage context files for AI agents. List, view, add, or edit project context and spec files. |
| **create-project** | `/automaker:create-project` | Create a new project with Kanban board, initial features, and agent configuration. |
| **create-project-features** | `/automaker:create-project-features` | Add a batch of features to an existing project with proper dependencies and ordering. |
| **scaffold-project** | `/automaker:scaffold-project` | Scaffold project boilerplate (directory structure, config files, initial code). |
| **sparc-prd** | `/automaker:sparc-prd` | Generate a SPARC-formatted PRD (Product Requirements Document) for a project or feature. |
| **deep-research** | `/automaker:deep-research` | Conduct deep research on a topic and produce a structured report for agent context. |

## Agents

Agents are subagent workers launched by skills. Reference as `automaker:<agent-name>`.

| Agent | File | Description |
|-------|------|-------------|
| **feature-planner** | `agents/feature-planner.md` | Breaks down complex features into smaller, implementable tasks with proper dependencies. |
| **feature-factory** | `agents/feature-factory.md` | Implements features end-to-end: reads spec, writes code, runs tests, and creates a PR. |
| **agent-reviewer** | `agents/agent-reviewer.md` | Reviews completed agent work and provides structured feedback on correctness, security, and tests. |
| **codebase-analyzer** | `agents/codebase-analyzer.md` | Analyzes codebase structure, patterns, and suggests optimal feature execution order. |
| **prd-reviewer** | `agents/prd-reviewer.md` | Reviews a PRD for completeness, ambiguity, and implementability. |
| **project-scaffold** | `agents/project-scaffold.md` | Generates project scaffolding based on PRD and tech stack requirements. |
| **deep-research** | `agents/deep-research.md` | Deep research agent for gathering technical context, competitive analysis, and best practices. |
| **sparc-prd** | `agents/sparc-prd.md` | Generates SPARC-formatted PRDs from high-level descriptions. |

## Hooks

This plugin does not define any Claude Code hooks.

## Plugin Structure

```
plugins/automaker/
├── .claude-plugin/
│   └── plugin.json              # Plugin manifest (name, version, description, MCP config)
├── agents/
│   ├── agent-reviewer.md        # Agent work reviewer
│   ├── codebase-analyzer.md     # Architecture and dependency analyzer
│   ├── deep-research.md         # Deep research agent
│   ├── feature-factory.md       # End-to-end feature implementer
│   ├── feature-planner.md       # Feature breakdown and planning
│   ├── prd-reviewer.md          # PRD review and feedback
│   ├── project-scaffold.md      # Project scaffolding generator
│   └── sparc-prd.md             # SPARC PRD generator
├── skills/
│   ├── auto-mode                # Autonomous processing control
│   ├── board                    # Kanban board management
│   ├── context                  # Context file management
│   ├── create-project           # New project creation
│   ├── create-project-features  # Batch feature creation
│   ├── deep-research            # Deep research skill
│   ├── orchestrate              # Dependency and execution order
│   ├── scaffold-project         # Project scaffolding skill
│   └── sparc-prd                # SPARC PRD generation
└── README.md
```

## MCP Tools Available

### Feature Management

- `list_features` - List all features by status
- `get_feature` - Get feature details
- `create_feature` - Create a new feature
- `update_feature` - Update feature properties
- `delete_feature` - Delete a feature
- `move_feature` - Move to different column

### Agent Control

- `start_agent` - Start an agent on a feature
- `stop_agent` - Stop a running agent
- `list_running_agents` - List active agents
- `get_agent_output` - Get agent execution log
- `send_message_to_agent` - Send message to running agent

### Queue Management

- `queue_feature` - Add feature to queue
- `list_queue` - List queued features
- `clear_queue` - Clear the queue

### Context Files

- `list_context_files` - List context files
- `get_context_file` - Read a context file
- `create_context_file` - Create a context file
- `delete_context_file` - Delete a context file

### Project Spec

- `get_project_spec` - Get spec.md content
- `update_project_spec` - Update spec.md

### Orchestration

- `set_feature_dependencies` - Set feature dependencies
- `get_dependency_graph` - Get full dependency graph
- `start_auto_mode` - Start auto-mode
- `stop_auto_mode` - Stop auto-mode
- `get_auto_mode_status` - Check auto-mode status
- `get_execution_order` - Get resolved execution order

### Utilities

- `health_check` - Check server status
- `get_board_summary` - Get feature counts by status

## Configuration

The plugin connects to Automaker via the MCP server. Configure the API URL in `.claude-plugin/plugin.json`:

```json
{
  "mcpServers": {
    "automaker": {
      "command": "node",
      "args": ["packages/mcp-server/dist/index.js"],
      "env": {
        "AUTOMAKER_API_URL": "http://localhost:3008"
      }
    }
  }
}
```
