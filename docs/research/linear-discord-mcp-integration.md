# Linear & Discord MCP Integration Research

**Research Date**: 2026-02-05
**Purpose**: Integration of Linear (project management) and Discord (communication) MCP servers into agent workflow systems

---

## Executive Summary

Both Linear and Discord have mature MCP (Model Context Protocol) implementations that enable AI agents to:
- **Linear**: Create/manage issues, track projects, coordinate work with full CRUD operations
- **Discord**: Send notifications, manage channels, coordinate with humans via bot or webhook

**Key Findings**:
- Linear offers an **official hosted MCP server** with OAuth 2.1 authentication (recommended)
- Multiple community implementations exist for both platforms
- Discord has two approaches: **webhook-based** (simple, send-only) and **bot-based** (full bidirectional)
- Both integrate with Claude Code via simple CLI commands or configuration files

---

## Part 1: Linear MCP Integration

### 1.1 Official Implementation (RECOMMENDED)

**Provider**: Linear (Official)
**Type**: Remote hosted MCP server
**Status**: Active development, publicly available

#### Official Endpoints
- HTTP (Streamable): `https://mcp.linear.app/mcp` (recommended)
- SSE: `https://mcp.linear.app/sse`

#### Authentication
Two methods supported:

1. **OAuth 2.1 with Dynamic Client Registration** (default, recommended)
   - No API key management required
   - Browser-based authentication flow
   - Automatic token refresh

2. **Direct Token Authentication** (for programmatic access)
   - Pass credentials via `Authorization: Bearer <token>` header
   - Supports both OAuth tokens and Personal API Keys
   - Read-only access via restricted API keys

#### Installation

**Claude Code**:
```bash
claude mcp add --transport http linear-server https://mcp.linear.app/mcp
# Then authenticate
/mcp
```

**Claude Desktop** (Free/Pro):
```json
{
  "mcpServers": {
    "linear": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.linear.app/mcp"]
    }
  }
}
```
Config location: `~/Library/Application Support/Claude/claude_desktop_config.json`

**Cursor**:
Add to `~/.cursor/mcp.json`:
```json
{
  "mcpServers": {
    "linear": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.linear.app/mcp"]
    }
  }
}
```

**VS Code** (with Claude extension):
Add to `~/Library/Application Support/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json`

#### Official Server Capabilities
Per Linear documentation:
> "Tools available for finding, creating, and updating objects in Linear like issues, projects, and comments — with more functionality on the way."

Core operations supported:
- Search, create, and update issues
- Manage projects and comments
- Query teams and organization data

#### Known Issues
- **Reliability concerns**: 34% timeout rate reported due to SSE idle timeouts
- **Limited documentation**: Exact tool schemas not publicly documented
- **Evolving feature set**: "More functionality on the way" suggests incomplete coverage

#### API Key Setup (for direct token auth)
1. Log into linear.app
2. Access Settings via organization avatar
3. Navigate to "Security & access"
4. Create new key under "Personal API Keys"

---

### 1.2 Community Implementation: tacticlaunch/mcp-linear

**Provider**: TacticLaunch (Community)
**Type**: Self-hosted npm package
**Status**: Active, feature-rich, well-documented
**GitHub**: https://github.com/tacticlaunch/mcp-linear
**NPM**: `@tacticlaunch/mcp-linear`

#### Why Consider This Alternative?
- **Comprehensive tool coverage**: 50+ implemented tools vs official's limited set
- **Full documentation**: Complete TOOLS.md with all parameters
- **Local control**: Self-hosted, no reliance on Linear's hosted service
- **GraphQL flexibility**: Built on Linear's GraphQL API with full access

#### Installation

**Smithery (Recommended)**:
```bash
# For Claude Desktop
npx -y @smithery/cli install @tacticlaunch/mcp-linear --client claude

# For Cursor
npx -y @smithery/cli install @tacticlaunch/mcp-linear --client cursor
```

**Manual Configuration**:
```json
{
  "mcpServers": {
    "linear": {
      "command": "npx",
      "args": ["-y", "@tacticlaunch/mcp-linear"],
      "env": {
        "LINEAR_API_TOKEN": "<YOUR_TOKEN>"
      }
    }
  }
}
```

**Global Installation**:
```bash
npm install -g @tacticlaunch/mcp-linear
export LINEAR_API_TOKEN=YOUR_TOKEN
mcp-linear
```

#### Complete Tool Reference

**User & Organization (4 tools)**:
- `linear_getViewer` - Get authenticated user info
- `linear_getOrganization` - Get organization details
- `linear_getUsers` - List organization users
- `linear_getLabels` - Get issue labels

**Team Management (1 tool)**:
- `linear_getTeams` - List all teams

**Project Management (6 tools)**:
- `linear_getProjects` - List projects
- `linear_createProject` - Create new project
- `linear_updateProject` - Modify project settings
- `linear_addIssueToProject` - Link issue to project
- `linear_getProjectIssues` - Get project's issues

**Issue Management (19 tools)**:
- `linear_getIssues` - Fetch recent issues
- `linear_getIssueById` - Get specific issue by ID/identifier
- `linear_searchIssues` - Search with filters (team, assignee, status, priority)
- `linear_createIssue` - Create new issue
  - Parameters: title (required), description (markdown), teamId (required), assigneeId, priority (0-4), labels
- `linear_updateIssue` - Modify existing issue
- `linear_assignIssue` - Assign to user
- `linear_subscribeToIssue` - Subscribe to updates (In Progress)
- `linear_convertIssueToSubtask` - Convert to subtask
- `linear_createIssueRelation` - Create relationships (In Progress)
- `linear_archiveIssue` - Archive issue
- `linear_setIssuePriority` - Set priority (0=None, 1=Urgent, 2=High, 3=Medium, 4=Low)
- `linear_transferIssue` - Move between teams
- `linear_duplicateIssue` - Clone issue
- `linear_getIssueHistory` - View change history
- `linear_createComment` - Add comment to issue
- `linear_getComments` - Get all issue comments
- `linear_addIssueLabel` - Attach label
- `linear_removeIssueLabel` - Remove label

**Cycle Management (4 tools)**:
- `linear_getCycles` - List all cycles
- `linear_getActiveCycle` - Get current active cycle for team
- `linear_addIssueToCycle` - Add issue to cycle

**Initiative Management (11 tools)**:
- `linear_getInitiatives` - List initiatives
- `linear_getInitiativeById` - Get specific initiative
- `linear_createInitiative` - Create new initiative
- `linear_updateInitiative` - Modify initiative
- `linear_archiveInitiative` - Archive initiative
- `linear_unarchiveInitiative` - Restore archived initiative
- `linear_deleteInitiative` - Move to trash
- `linear_getInitiativeProjects` - Get linked projects
- `linear_addProjectToInitiative` - Link project
- `linear_removeProjectFromInitiative` - Unlink project

**Workflow Management (1 tool)**:
- `linear_getWorkflowStates` - List all workflow states

**Planned Tools** (100+ additional tools documented in TOOLS.md):
- Workflow state creation/updates
- Comment management (update, delete)
- Advanced project management
- Advanced cycle operations
- Milestone management
- Roadmap tools
- Team CRUD operations
- Custom fields
- Issue templates
- Bulk import/export
- Webhooks and integrations
- Notifications management
- Favorites/pinning
- User preferences
- Saved views/filters
- Metrics and reporting
- Audit/history tracking

#### Example Usage Patterns

Natural language commands the system understands:
```
"Show me all my Linear issues"
"Create a new issue titled 'Fix login bug' in the Frontend team"
"Change the status of issue FE-123 to 'In Progress'"
"Assign issue BE-456 to John Smith"
"Add a comment to issue UI-789: 'This needs to be fixed by Friday'"
"List all high-priority issues assigned to me"
"Show all issues in the current sprint"
```

#### Tool Schema Examples

**Creating Issues**:
```typescript
{
  title: string;           // Required
  description?: string;    // Markdown supported
  teamId: string;          // Required
  assigneeId?: string;
  priority?: number;       // 0-4
  labels?: string[];       // Array of label IDs
}
```

**Listing Issues**:
```typescript
{
  teamId?: string;         // Filter by team
  assigneeId?: string;     // Filter by assignee
  status?: string;         // Filter by workflow state
  first?: number;          // Limit results (default: 50)
}
```

---

### 1.3 Comparison: Official vs Community

| Feature | Official (linear.app) | Community (tacticlaunch) |
|---------|----------------------|--------------------------|
| **Authentication** | OAuth 2.1 + API Key | API Key only |
| **Hosting** | Remote (Linear's servers) | Self-hosted (npx/npm) |
| **Setup Complexity** | Simple (one URL) | Simple (npm package) |
| **Tool Count** | ~10-15 (limited docs) | 50+ implemented, 100+ planned |
| **Documentation** | Basic | Comprehensive (TOOLS.md) |
| **Reliability** | 34% timeout rate reported | Depends on your infrastructure |
| **Control** | No control over updates | Full control |
| **GraphQL Access** | Abstracted | Direct GraphQL API access |
| **Maintenance** | Official Linear team | Community-maintained |

**Recommendation**:
- Use **official** for simplicity and OAuth requirements
- Use **tacticlaunch** for comprehensive features, custom deployments, or when you need specific tools not yet available in official version

---

## Part 2: Discord MCP Integration

### 2.1 Bot-Based Implementation: SaseQ/discord-mcp (RECOMMENDED)

**Provider**: SaseQ (Community)
**Type**: Full Discord bot with JDA library (Java)
**Status**: Active development (171 stars, 38 forks, MIT license)
**GitHub**: https://github.com/SaseQ/discord-mcp
**Language**: Java (99.3%)

#### Why Bot-Based?
- **Full bidirectional communication**: Read AND write messages
- **Rich Discord features**: Reactions, threads, channels, webhooks
- **Real-time interactions**: Handle live conversations
- **Complete API access**: Full Discord bot capabilities

#### Available Tools (22 tools)

**Server Information (1 tool)**:
- `get_server_info` - Retrieve Discord server metadata

**User Management (5 tools)**:
- `get_user_id_by_name` - Look up user IDs for mentions
- `send_private_message` - DM specific users
- `edit_private_message` - Modify sent DMs
- `delete_private_message` - Remove DM messages
- `read_private_messages` - Access recent DM history

**Message Management (6 tools)**:
- `send_message` - Post to specific channels
- `edit_message` - Modify channel messages
- `delete_message` - Remove messages
- `read_messages` - Retrieve recent channel history
- `add_reaction` - Apply emoji reactions
- `remove_reaction` - Delete reactions

**Channel Management (4 tools)**:
- `create_text_channel` - Create new channels
- `delete_channel` - Remove channels
- `find_channel` - Locate channels by name and server ID
- `list_channels` - Display all available channels

**Category Management (4 tools)**:
- `create_category` - Organize channels in categories
- `delete_category` - Remove category folders
- `find_category` - Search categories by name
- `list_channels_in_category` - View grouped channels

**Webhook Management (4 tools)**:
- `create_webhook` - Establish webhook endpoints
- `delete_webhook` - Remove webhooks
- `list_webhooks` - Display channel webhooks
- `send_webhook_message` - Post via webhook (custom username/avatar)

#### Installation Methods

**Docker (Recommended)**:
```json
{
  "mcpServers": {
    "discord": {
      "command": "docker",
      "args": [
        "run", "--rm", "-i",
        "-e", "DISCORD_TOKEN=<YOUR_BOT_TOKEN>",
        "-e", "DISCORD_GUILD_ID=<YOUR_SERVER_ID>",
        "saseq/discord-mcp:latest"
      ]
    }
  }
}
```

**Claude Code**:
```bash
claude mcp add discord -- docker run --rm -i \
  -e DISCORD_TOKEN=<TOKEN> \
  -e DISCORD_GUILD_ID=<ID> \
  saseq/discord-mcp:latest
```

**Smithery**:
```bash
npx -y @smithery/cli@latest install @SaseQ/discord-mcp \
  --client <NAME> --key <KEY>
```

**Manual Build**:
```bash
git clone https://github.com/SaseQ/discord-mcp
cd discord-mcp
mvn clean package
# JAR outputs to /target directory
```

#### Configuration

**Environment Variables**:
- `DISCORD_TOKEN` (Required): Bot authentication token
- `DISCORD_GUILD_ID` (Optional): Default server ID (allows omitting guildId from tool calls)

#### Discord Bot Setup

1. **Create Application**: Go to [Discord Developer Portal](https://discord.com/developers)
2. **Create Bot**:
   - Navigate to "Bot" tab
   - Click "Add Bot"
   - Enable ALL three Privileged Gateway Intents:
     - Presence Intent
     - Server Members Intent
     - Message Content Intent (CRITICAL for reading messages)
   - Copy Bot Token

3. **Set Permissions**:
   - Go to "OAuth2 > URL Generator"
   - Select scopes: `bot`, `applications.commands`
   - Grant Administrator permissions (or fine-tune as needed)
   - Copy generated URL

4. **Add Bot to Server**:
   - Paste URL into browser
   - Select server and authorize

#### Example Usage

```
# Sending messages
"Send a message to #general: 'Deployment starting in 5 minutes'"
"DM @username about the feature update"

# Reading and responding
"What are the last 10 messages in #support?"
"Check if anyone mentioned 'bug' in #general today"

# Channel management
"Create a new channel called 'sprint-planning'"
"List all channels in the Development category"

# Reactions and engagement
"Add a checkmark reaction to the last message in #standup"
"Delete my last message in #announcements"
```

---

### 2.2 Webhook-Based Implementation: genm/mcp-server-discord-webhook

**Provider**: genm (Community)
**Type**: Webhook-only (send messages only)
**Status**: Minimalist, focused implementation

#### Why Webhook-Based?
- **Simplicity**: No bot setup, no OAuth, no persistent connection
- **Security**: No gateway connection, no privileged intents needed
- **Lightweight**: Perfect for notifications and status updates
- **Custom Identity**: Messages can have custom usernames and avatars

#### Limitations
- **Send-only**: Cannot read messages or channel history
- **No reactions**: Cannot add reactions or interactive elements
- **No management**: Cannot create channels or manage server

#### When to Use Webhooks vs Bot

| Use Case | Webhook | Bot |
|----------|---------|-----|
| Agent status notifications | Yes | Yes |
| Task completion alerts | Yes | Yes |
| Error reporting | Yes | Yes |
| Reading user messages | No | Yes |
| Two-way conversations | No | Yes |
| Channel management | No | Yes |
| Reactions and threads | No | Yes |

**Recommendation**:
- Use **webhooks** for simple one-way notifications
- Use **bot** for any two-way interaction or management tasks

---

### 2.3 Discord Webhook Setup (for webhook-based approach)

#### Creating Webhooks via API

```bash
curl -X POST "https://discord.com/api/channels/<CHANNEL_ID>/webhooks" \
  -H "Authorization: Bot <BOT_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"name": "My Webhook"}'
```

#### Webhook Configuration

Webhooks provide a simple URL that accepts POST requests:
```
https://discord.com/api/webhooks/<webhook_id>/<webhook_token>
```

No authentication needed beyond the webhook URL itself.

---

## Part 3: Integration with Agent Workflow Systems

### 3.1 Claude Code Plugin Integration

#### Plugin-Based MCP Bundling

Claude Code supports plugins that bundle MCP servers, automatically providing tools when the plugin is enabled.

**Key Concepts**:
- **Scope levels**: `local` (project-only), `project` (shared via `.mcp.json`), `user` (all projects)
- **Auto-enable**: By default, all defined MCPs are enabled when Claude Code starts
- **Plugin bundling**: Plugins can include MCP servers that activate with the plugin

#### Creating a Plugin with Bundled MCPs

**Plugin structure**:
```
my-plugin/
├── plugin.json           # Plugin metadata
├── mcp-config.json       # MCP server configurations
└── README.md
```

**Example `plugin.json`**:
```json
{
  "name": "workflow-agents",
  "version": "1.0.0",
  "description": "Linear and Discord integration for agent workflows",
  "mcpServers": {
    "linear": {
      "command": "npx",
      "args": ["-y", "@tacticlaunch/mcp-linear"],
      "env": {
        "LINEAR_API_TOKEN": "${LINEAR_API_TOKEN}"
      }
    },
    "discord": {
      "command": "docker",
      "args": [
        "run", "--rm", "-i",
        "-e", "DISCORD_TOKEN=${DISCORD_TOKEN}",
        "-e", "DISCORD_GUILD_ID=${DISCORD_GUILD_ID}",
        "saseq/discord-mcp:latest"
      ]
    }
  }
}
```

**Environment variables setup** (`.env` or shell):
```bash
export LINEAR_API_TOKEN="your_linear_api_token"
export DISCORD_TOKEN="your_discord_bot_token"
export DISCORD_GUILD_ID="your_server_id"
```

#### Installing as User-Scoped (Global)

Make MCPs available across all projects:

```bash
# Linear
claude mcp add --transport stdio --scope user linear \
  -- npx -y @tacticlaunch/mcp-linear

# Discord
claude mcp add --transport stdio --scope user discord \
  -- docker run --rm -i \
  -e DISCORD_TOKEN=${DISCORD_TOKEN} \
  -e DISCORD_GUILD_ID=${DISCORD_GUILD_ID} \
  saseq/discord-mcp:latest
```

#### Managing Enabled/Disabled State

**Via `.claude/CLAUDE.md` (project-level)**:
```markdown
disabledMcpServers: ["linear", "discord"]
```

**Via `/mcp` command**: Interactive interface to view and toggle MCP servers

**Selective enabling**: Configure 20-30 MCPs globally, keep only 5-6 enabled per project

---

### 3.2 Integration with Your Automaker Plugin

#### Current Automaker Context

Your project uses:
- **Automaker plugin**: Agent workflow orchestration with features, tasks, queues
- **RPG MCP server**: 80+ tools for game mechanics (dice, combat, sessions)
- **Monorepo structure**: TypeScript packages with Turbo build orchestration

#### Integration Strategy

**Option 1: Separate MCP Servers (Recommended)**
- Keep Linear and Discord as separate MCP servers
- Agents access them alongside Automaker and RPG tools
- Each system maintains clear boundaries

**Option 2: Unified Tool Registry**
- Create a shared tool registry in your `@rpg-mcp/tools` package
- Add Linear and Discord adapters
- Benefits: Consistent error handling, event bus integration
- Tradeoff: More maintenance, tighter coupling

**Option 3: Hybrid Approach**
- Use official Linear/Discord MCPs for standard operations
- Create custom tools in `@rpg-mcp/tools` for workflow-specific integrations
- Example: `automaker_create_feature_with_linear_issue` combines both systems

#### Example Integration: Feature → Linear Issue Sync

**Automaker Feature Creation**:
```typescript
// When creating a feature in Automaker
const feature = await createFeature({
  title: "Add user authentication",
  description: "Implement JWT-based auth...",
  complexity: "medium"
});

// Automatically create Linear issue
const linearIssue = await linear_createIssue({
  title: feature.title,
  description: feature.description,
  teamId: "TEAM_ID",
  priority: complexityToPriority(feature.complexity)
});

// Link them
feature.metadata.linearIssueId = linearIssue.id;
```

**Discord Notifications**:
```typescript
// When agent starts working on feature
await send_message({
  channelId: "STATUS_CHANNEL_ID",
  content: `🤖 Agent started working on: ${feature.title}\n📋 Linear: ${linearIssue.url}`
});

// When feature completes
await send_message({
  channelId: "STATUS_CHANNEL_ID",
  content: `✅ Feature completed: ${feature.title}\n🔗 PR: ${prUrl}`
});
```

#### Event Bus Integration

Extend your existing event system to bridge MCP tools:

```typescript
// In @rpg-mcp/tools/src/events/types.ts
export enum EventTypes {
  // ... existing events
  LINEAR_ISSUE_CREATED = "linear:issue:created",
  LINEAR_ISSUE_UPDATED = "linear:issue:updated",
  DISCORD_MESSAGE_SENT = "discord:message:sent",
}

// In Automaker features
ctx.eventBus.on(EventTypes.FEATURE_STARTED, async (event) => {
  // Create Linear issue
  // Send Discord notification
});
```

---

### 3.3 Agent Workflow Patterns

#### Pattern 1: Status Broadcasting

**Use Case**: Agent reports progress to Discord channel

```typescript
async function reportProgress(
  phase: string,
  status: "started" | "progress" | "completed" | "failed"
) {
  const emoji = {
    started: "🚀",
    progress: "⚙️",
    completed: "✅",
    failed: "❌"
  }[status];

  await send_message({
    channelId: PROGRESS_CHANNEL,
    content: `${emoji} ${phase}: ${status}`
  });
}
```

#### Pattern 2: Linear-Driven Work Queue

**Use Case**: Agent picks up Linear issues automatically

```typescript
async function processLinearQueue() {
  // Get issues in "To Do" state
  const issues = await linear_searchIssues({
    status: "To Do",
    assigneeId: "AGENT_USER_ID",
    first: 10
  });

  for (const issue of issues) {
    // Create Automaker feature from Linear issue
    const feature = await createFeature({
      title: issue.title,
      description: issue.description,
      metadata: { linearIssueId: issue.id }
    });

    // Start agent on feature
    await startAgent({
      featureId: feature.id,
      useWorktrees: true
    });
  }
}
```

#### Pattern 3: Discord Command Interface

**Use Case**: Humans trigger agent actions via Discord

```typescript
async function handleDiscordCommands() {
  // Read recent messages
  const messages = await read_messages({
    channelId: COMMAND_CHANNEL,
    limit: 10
  });

  for (const msg of messages) {
    if (msg.content.startsWith("!agent")) {
      const command = parseCommand(msg.content);

      switch (command.action) {
        case "start":
          await startAutomakerFeature(command.featureId);
          await add_reaction({ messageId: msg.id, emoji: "✅" });
          break;
        case "status":
          const status = await getAutomakerStatus();
          await send_message({
            channelId: msg.channelId,
            content: formatStatus(status)
          });
          break;
      }
    }
  }
}
```

#### Pattern 4: Failure Escalation

**Use Case**: Agent escalates failures to humans

```typescript
async function handleAgentFailure(feature: Feature, error: Error) {
  // Create Linear issue for human review
  const issue = await linear_createIssue({
    title: `[AGENT FAILURE] ${feature.title}`,
    description: `
Agent failed after ${feature.retryCount} attempts.

**Error**: ${error.message}

**Feature**: ${feature.id}
**Last attempt**: ${feature.lastAttemptAt}

\`\`\`
${error.stack}
\`\`\`
    `,
    teamId: TEAM_ID,
    priority: 1, // Urgent
    labels: ["agent-failure", "needs-review"]
  });

  // Notify Discord
  await send_message({
    channelId: ALERTS_CHANNEL,
    content: `🚨 Agent failure needs review\n📋 ${issue.url}\n<@HUMAN_ID>`
  });
}
```

---

## Part 4: Implementation Recommendations

### 4.1 Recommended Setup for Agent Workflows

**For Your Use Case** (Automaker + agent orchestration):

1. **Linear**: Use `@tacticlaunch/mcp-linear`
   - Reason: Comprehensive tool set, self-hosted control
   - Alternative: Official if you prefer OAuth and simpler setup

2. **Discord**: Use `SaseQ/discord-mcp` (bot-based)
   - Reason: Full bidirectional communication needed for agent coordination
   - Alternative: Webhook-based if only status notifications needed

3. **Configuration Scope**: User-scoped (global)
   - Reason: Available across all projects, consistent agent access
   - Selective disable per project as needed

4. **Integration Style**: Separate MCP servers (Option 1)
   - Reason: Simpler, less coupling, easier maintenance
   - Use your event bus to coordinate between systems

---

### 4.2 Setup Checklist

#### Linear Setup

- [ ] Obtain Linear API token from Security settings
- [ ] Install MCP server: `npx -y @smithery/cli install @tacticlaunch/mcp-linear --client claude`
- [ ] Configure environment: `export LINEAR_API_TOKEN="..."`
- [ ] Test connection: `/mcp` in Claude Code → verify linear tools appear
- [ ] Test basic operation: "Show me all Linear issues"
- [ ] Identify team IDs for your projects
- [ ] Document label IDs for common tags

#### Discord Setup

- [ ] Create Discord application at Developer Portal
- [ ] Create bot and enable all 3 Privileged Gateway Intents
- [ ] Copy bot token
- [ ] Generate OAuth URL with bot + applications.commands scopes
- [ ] Add bot to server with appropriate permissions
- [ ] Copy server (guild) ID
- [ ] Install MCP server via Docker or manual build
- [ ] Configure environment: `export DISCORD_TOKEN="..." DISCORD_GUILD_ID="..."`
- [ ] Test connection: Send test message to channel
- [ ] Set up dedicated channels: #agent-status, #agent-alerts, #agent-commands
- [ ] Document channel IDs for programmatic access

#### Integration Setup

- [ ] Add MCP servers to Claude Code with `--scope user`
- [ ] Create environment variable file: `.env.mcp` with all tokens
- [ ] Document available tools for your team
- [ ] Create wrapper functions for common operations
- [ ] Set up event bus listeners for cross-system coordination
- [ ] Implement error handling and retry logic
- [ ] Add monitoring for MCP server health
- [ ] Create runbook for common issues

---

### 4.3 Gotchas and Limitations

#### Linear Gotchas

1. **UUID vs Identifier**: When creating sub-tasks, use UUID (not "ENG-123" identifier) for `parentId`
2. **Official server timeouts**: 34% timeout rate reported on official hosted server
3. **Rate limits**: Linear API has rate limits; implement exponential backoff
4. **Team ID requirement**: Most operations require `teamId` - cache these
5. **Evolving API**: Official MCP "with more functionality on the way" means breaking changes possible
6. **Deprecated servers**: Some community servers no longer maintained - check recent commits

#### Discord Gotchas

1. **Privileged Intents REQUIRED**: Must enable Message Content Intent to read messages
2. **Bot vs Webhook confusion**: Webhooks can't read, bots can't be anonymous
3. **Docker networking**: If using Docker MCP, ensure network access to Discord
4. **Java dependency**: SaseQ implementation requires Java runtime
5. **Message limits**: Can only fetch recent messages (typically last 50-100)
6. **Rate limits**: Discord has strict rate limits; implement queuing
7. **GUILD_ID parameter**: If not set in env, must pass to every tool call

#### General MCP Gotchas

1. **Environment variable escaping**: Use `${VAR}` syntax in config files
2. **Timeout configuration**: Set `MCP_TIMEOUT=10000` for slow-starting servers
3. **Scope confusion**: `--scope user` (new) vs `--scope global` (old terminology)
4. **Too many MCPs**: Keep only 5-6 enabled per project for performance
5. **Auth cache issues**: Clear with `rm -rf ~/.mcp-auth` if auth broken
6. **Transport types**: `http` for remote, `stdio` for local npm packages

---

### 4.4 Security Considerations

#### API Token Management

```bash
# Store in a secure location
~/.config/mcp-secrets/
  linear-token.txt
  discord-token.txt

# Reference in config via shell expansion
export LINEAR_API_TOKEN=$(cat ~/.config/mcp-secrets/linear-token.txt)
```

#### Least Privilege

**Linear**:
- Use read-only API keys for query-only agents
- Separate keys per agent/environment
- Revoke keys immediately when compromised

**Discord**:
- Create role with minimal permissions needed
- Assign bot only to necessary channels
- Use webhook for send-only scenarios (no bot token exposure)

#### Audit Logging

```typescript
// Log all MCP tool calls for security audit
ctx.eventBus.on("tool:called", (event) => {
  console.log(JSON.stringify({
    timestamp: new Date(),
    tool: event.toolName,
    user: event.userId,
    params: sanitize(event.params)
  }));
});
```

---

## Part 5: Example Integration Code

### 5.1 Unified Agent Coordinator

```typescript
// File: packages/tools/src/workflows/agent-coordinator.ts

import { defineSharedTool } from "../helpers.js";
import { z } from "zod";

export const StartAgentWorkflowInputSchema = z.object({
  featureTitle: z.string(),
  featureDescription: z.string(),
  complexity: z.enum(["small", "medium", "large", "architectural"]),
  linearTeamId: z.string(),
  discordChannelId: z.string(),
  assignToHuman: z.boolean().optional()
});

export const startAgentWorkflowTool = defineSharedTool({
  name: "start_agent_workflow",
  description: "Create feature in Automaker, Linear issue, and notify Discord",
  inputSchema: StartAgentWorkflowInputSchema,
  handler: async (input, ctx) => {
    try {
      // 1. Create Linear issue
      const linearIssue = await ctx.linearClient.createIssue({
        title: input.featureTitle,
        description: input.featureDescription,
        teamId: input.linearTeamId,
        priority: complexityToPriority(input.complexity)
      });

      // 2. Create Automaker feature
      const feature = await ctx.automaker.createFeature({
        title: input.featureTitle,
        description: input.featureDescription,
        complexity: input.complexity,
        metadata: {
          linearIssueId: linearIssue.id,
          linearIssueUrl: linearIssue.url
        }
      });

      // 3. Notify Discord
      await ctx.discordClient.sendMessage({
        channelId: input.discordChannelId,
        content: `
🚀 **New Agent Workflow Started**

**Feature**: ${input.featureTitle}
**Complexity**: ${input.complexity}
**Linear**: ${linearIssue.url}
**Automaker**: ${feature.id}

${input.assignToHuman ? `<@${input.assignToHuman}>` : "Agent will handle automatically"}
        `.trim()
      });

      // 4. Start agent if not assigned to human
      if (!input.assignToHuman) {
        await ctx.automaker.startAgent({
          featureId: feature.id,
          useWorktrees: true
        });
      }

      return {
        success: true,
        feature,
        linearIssue,
        message: "Workflow started successfully"
      };

    } catch (error) {
      // Notify failure
      await ctx.discordClient.sendMessage({
        channelId: input.discordChannelId,
        content: `❌ Failed to start workflow: ${error.message}`
      });
      throw error;
    }
  }
});

function complexityToPriority(complexity: string): number {
  const map = { small: 4, medium: 3, large: 2, architectural: 1 };
  return map[complexity] ?? 3;
}
```

---

### 5.2 Event-Driven Notifications

```typescript
// File: packages/tools/src/workflows/event-notifications.ts

import { EventTypes } from "../events/types.js";

export function setupWorkflowNotifications(eventBus, discordClient) {
  // Feature started
  eventBus.on(EventTypes.FEATURE_STARTED, async (event) => {
    await discordClient.sendMessage({
      channelId: process.env.DISCORD_STATUS_CHANNEL,
      content: `⚙️ Agent started: ${event.featureTitle}`
    });
  });

  // Feature completed
  eventBus.on(EventTypes.FEATURE_COMPLETED, async (event) => {
    await discordClient.sendMessage({
      channelId: process.env.DISCORD_STATUS_CHANNEL,
      content: `
✅ **Feature Completed**

${event.featureTitle}

**PR**: ${event.prUrl}
**Duration**: ${event.durationMinutes}m
**Commits**: ${event.commitCount}
      `.trim()
    });

    // Update Linear issue
    await linearClient.updateIssue({
      issueId: event.linearIssueId,
      status: "Done"
    });

    // Add completion comment
    await linearClient.createComment({
      issueId: event.linearIssueId,
      body: `Completed by AI agent\n\nPR: ${event.prUrl}`
    });
  });

  // Feature failed
  eventBus.on(EventTypes.FEATURE_FAILED, async (event) => {
    await discordClient.sendMessage({
      channelId: process.env.DISCORD_ALERTS_CHANNEL,
      content: `
🚨 **Agent Failure - Needs Review**

${event.featureTitle}

**Error**: ${event.error}
**Retries**: ${event.retryCount}
**Linear**: ${event.linearIssueUrl}

<@${process.env.HUMAN_ENGINEER_ID}>
      `.trim()
    });

    // Update Linear with failure info
    await linearClient.updateIssue({
      issueId: event.linearIssueId,
      priority: 1, // Urgent
      labels: ["agent-failure"]
    });
  });
}
```

---

### 5.3 Discord Command Handler

```typescript
// File: packages/tools/src/workflows/discord-commands.ts

export async function pollDiscordCommands(
  discordClient,
  automaker,
  linearClient
) {
  const messages = await discordClient.readMessages({
    channelId: process.env.DISCORD_COMMAND_CHANNEL,
    limit: 10
  });

  for (const msg of messages) {
    if (!msg.content.startsWith("!agent")) continue;

    const [, command, ...args] = msg.content.split(" ");

    try {
      switch (command) {
        case "start":
          const featureId = args[0];
          await automaker.startAgent({ featureId });
          await discordClient.addReaction({
            messageId: msg.id,
            emoji: "✅"
          });
          break;

        case "stop":
          const stoppedId = args[0];
          await automaker.stopAgent({ featureId: stoppedId });
          await discordClient.sendMessage({
            channelId: msg.channelId,
            content: `🛑 Stopped agent for feature ${stoppedId}`
          });
          break;

        case "status":
          const status = await automaker.getBoardSummary({
            projectPath: process.env.PROJECT_PATH
          });
          await discordClient.sendMessage({
            channelId: msg.channelId,
            content: formatBoardStatus(status)
          });
          break;

        case "sync":
          await syncLinearToAutomaker(linearClient, automaker);
          await discordClient.addReaction({
            messageId: msg.id,
            emoji: "🔄"
          });
          break;

        default:
          await discordClient.sendMessage({
            channelId: msg.channelId,
            content: `Unknown command: ${command}\n\nAvailable: start, stop, status, sync`
          });
      }
    } catch (error) {
      await discordClient.sendMessage({
        channelId: msg.channelId,
        content: `❌ Error: ${error.message}`
      });
    }
  }
}

function formatBoardStatus(status) {
  return `
📊 **Automaker Board Status**

**Backlog**: ${status.backlog}
**In Progress**: ${status.inProgress}
**Review**: ${status.review}
**Done**: ${status.done}

**Running Agents**: ${status.runningAgents}
  `.trim();
}
```

---

## Part 6: Testing and Validation

### 6.1 Testing MCP Connections

```bash
# Test Linear
claude mcp test linear -- linear_getViewer
claude mcp test linear -- linear_getTeams

# Test Discord
claude mcp test discord -- get_server_info
claude mcp test discord -- list_channels
```

### 6.2 Integration Tests

```typescript
// tests/integration/linear-discord.test.ts

describe("Linear + Discord Integration", () => {
  it("should create feature and notify Discord", async () => {
    const result = await startAgentWorkflow({
      featureTitle: "Test Feature",
      featureDescription: "Test description",
      complexity: "small",
      linearTeamId: TEST_TEAM_ID,
      discordChannelId: TEST_CHANNEL_ID
    });

    expect(result.success).toBe(true);
    expect(result.feature).toBeDefined();
    expect(result.linearIssue).toBeDefined();

    // Verify Discord message sent
    const messages = await discordClient.readMessages({
      channelId: TEST_CHANNEL_ID,
      limit: 1
    });
    expect(messages[0].content).toContain("Test Feature");
  });

  it("should escalate failures to Discord", async () => {
    const feature = await createFailingFeature();

    await handleAgentFailure(feature, new Error("Test error"));

    // Verify Linear issue created
    const issues = await linearClient.searchIssues({
      teamId: TEST_TEAM_ID,
      first: 1
    });
    expect(issues[0].title).toContain("[AGENT FAILURE]");

    // Verify Discord alert sent
    const messages = await discordClient.readMessages({
      channelId: ALERTS_CHANNEL,
      limit: 1
    });
    expect(messages[0].content).toContain("🚨");
  });
});
```

---

## Part 7: Monitoring and Observability

### 7.1 Health Checks

```typescript
// packages/tools/src/workflows/health-monitor.ts

export async function monitorMCPHealth() {
  const checks = [
    checkLinearConnection(),
    checkDiscordConnection()
  ];

  const results = await Promise.allSettled(checks);

  results.forEach((result, index) => {
    const service = ["Linear", "Discord"][index];
    if (result.status === "rejected") {
      console.error(`❌ ${service} MCP unhealthy:`, result.reason);
      // Send alert via Discord if available
    } else {
      console.log(`✅ ${service} MCP healthy`);
    }
  });
}

async function checkLinearConnection() {
  const viewer = await linearClient.getViewer();
  if (!viewer.id) throw new Error("Linear connection failed");
}

async function checkDiscordConnection() {
  const serverInfo = await discordClient.getServerInfo({
    guildId: process.env.DISCORD_GUILD_ID
  });
  if (!serverInfo.id) throw new Error("Discord connection failed");
}

// Run every 5 minutes
setInterval(monitorMCPHealth, 5 * 60 * 1000);
```

### 7.2 Metrics Collection

```typescript
// Track MCP tool usage
const mcpMetrics = {
  linear: { calls: 0, errors: 0, avgLatency: 0 },
  discord: { calls: 0, errors: 0, avgLatency: 0 }
};

export function wrapMCPTool(toolName, toolFn) {
  return async (...args) => {
    const start = Date.now();
    const service = toolName.startsWith("linear_") ? "linear" : "discord";

    try {
      mcpMetrics[service].calls++;
      const result = await toolFn(...args);
      const latency = Date.now() - start;
      mcpMetrics[service].avgLatency =
        (mcpMetrics[service].avgLatency + latency) / 2;
      return result;
    } catch (error) {
      mcpMetrics[service].errors++;
      throw error;
    }
  };
}

// Report metrics every hour
setInterval(() => {
  console.log("MCP Metrics:", JSON.stringify(mcpMetrics, null, 2));
}, 60 * 60 * 1000);
```

---

## Appendix: Quick Reference

### Linear Tools Cheat Sheet

```bash
# Get authenticated user
linear_getViewer

# List teams
linear_getTeams

# Search issues
linear_searchIssues { teamId: "...", status: "In Progress", first: 50 }

# Create issue
linear_createIssue {
  title: "Bug fix",
  description: "Details...",
  teamId: "...",
  priority: 1
}

# Update issue
linear_updateIssue { issueId: "...", status: "Done" }

# Add comment
linear_createComment { issueId: "...", body: "Comment text" }

# Get active cycle
linear_getActiveCycle { teamId: "..." }
```

### Discord Tools Cheat Sheet

```bash
# Send message
send_message { channelId: "...", content: "Message text" }

# Read messages
read_messages { channelId: "...", limit: 10 }

# Add reaction
add_reaction { messageId: "...", emoji: "👍" }

# Create channel
create_text_channel { name: "new-channel", guildId: "..." }

# List channels
list_channels { guildId: "..." }

# Send webhook message
send_webhook_message {
  webhookUrl: "...",
  content: "Message",
  username: "Custom Bot Name",
  avatarUrl: "..."
}
```

### Configuration Templates

**~/.claude.json** (User-scoped MCPs):
```json
{
  "mcpServers": {
    "linear": {
      "command": "npx",
      "args": ["-y", "@tacticlaunch/mcp-linear"],
      "env": {
        "LINEAR_API_TOKEN": "${LINEAR_API_TOKEN}"
      }
    },
    "discord": {
      "command": "docker",
      "args": [
        "run", "--rm", "-i",
        "-e", "DISCORD_TOKEN=${DISCORD_TOKEN}",
        "-e", "DISCORD_GUILD_ID=${DISCORD_GUILD_ID}",
        "saseq/discord-mcp:latest"
      ]
    }
  }
}
```

**.env.mcp** (Environment variables):
```bash
# Linear
LINEAR_API_TOKEN="lin_api_xxxxxxxxxxxxx"

# Discord
DISCORD_TOKEN="MTxxxxxxxxxx.xxxxxx.xxxxxxxxxxxxxxxxxxxxxxxxxxx"
DISCORD_GUILD_ID="123456789012345678"

# Channel IDs
DISCORD_STATUS_CHANNEL="123456789012345678"
DISCORD_ALERTS_CHANNEL="123456789012345678"
DISCORD_COMMAND_CHANNEL="123456789012345678"
```

---

## Sources

### Linear MCP Sources
- [Model Context Protocol Servers](https://github.com/modelcontextprotocol/servers)
- [Linear MCP Official Documentation](https://linear.app/docs/mcp)
- [TacticLaunch Linear MCP GitHub](https://github.com/tacticlaunch/mcp-linear)
- [Linear MCP Tools Documentation](https://github.com/tacticlaunch/mcp-linear/blob/main/TOOLS.md)
- [Linear Developers - GraphQL API](https://linear.app/developers/graphql)
- [Linear API Documentation](https://linear.app/docs/api-and-webhooks)
- [How to set up Linear MCP server](https://www.builder.io/blog/linear-mcp-server)

### Discord MCP Sources
- [SaseQ Discord MCP GitHub](https://github.com/SaseQ/discord-mcp)
- [Ultimate Guide to Discord MCP Server](https://skywork.ai/skypage/en/discord-mcp-server-guide/1981555833983528960)
- [Building a Model Context Protocol server for Discord](https://www.speakeasy.com/blog/build-a-mcp-server-tutorial)
- [AI-Powered Discord Communities Guide](https://www.ajeetraina.com/how-to-build-ai-powered-discord-communities-claude-docker-mcp-toolkit-guide/)
- [Bridging AI and Discord: Webhooks MCP Server](https://skywork.ai/skypage/en/ai-discord-genm-webhooks/1980819716392685568)

### Claude Code & MCP Configuration Sources
- [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp)
- [Configuring MCP Tools in Claude Code](https://scottspence.com/posts/configuring-mcp-tools-in-claude-code)
- [Add MCP Servers to Claude Code Guide](https://mcpcat.io/guides/adding-an-mcp-server-to-claude-code/)
- [Connect to local MCP servers](https://modelcontextprotocol.io/docs/develop/connect-local-servers)
- [Building Custom Connectors via Remote MCP Servers](https://support.claude.com/en/articles/11503834-building-custom-connectors-via-remote-mcp-servers)

### General MCP Sources
- [Model Context Protocol](https://modelcontextprotocol.io/)
- [Awesome MCP Servers](https://github.com/punkpeye/awesome-mcp-servers)
- [MCP Servers Directory](https://mcpservers.org/)
- [Glama MCP Hosting Platform](https://glama.ai/)

---

**Document Version**: 1.0
**Last Updated**: 2026-02-05
**Maintained By**: Research Team
