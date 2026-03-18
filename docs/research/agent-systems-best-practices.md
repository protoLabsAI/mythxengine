# Building Cohesive AI Agent Systems: Research Report

> Comprehensive research on Claude Code plugins, multi-agent orchestration, MCP best practices,
> skill/prompt engineering, and real-world patterns for building cohesive agent systems.
>
> Date: 2026-03-17

---

## Table of Contents

1. [Claude Code Plugin Architecture](#1-claude-code-plugin-architecture)
2. [Multi-Agent Orchestration Patterns](#2-multi-agent-orchestration-patterns)
3. [MCP (Model Context Protocol) Best Practices](#3-mcp-model-context-protocol-best-practices)
4. [Skill & Prompt Engineering for Agent Systems](#4-skill--prompt-engineering-for-agent-systems)
5. [Preventing Fragmentation & Tool Bloat](#5-preventing-fragmentation--tool-bloat)
6. [Real-World Examples & Production Patterns](#6-real-world-examples--production-patterns)
7. [Recommendations for MythxEngine](#7-recommendations-for-mythxengine)

---

## 1. Claude Code Plugin Architecture

### 1.1 Component Hierarchy

Claude Code's extensibility system has seven components, released between late 2024 and early 2026:

| Component       | Released | Purpose                                                       |
| --------------- | -------- | ------------------------------------------------------------- |
| **MCP Servers** | Nov 2024 | External tool/data integration via standardized protocol      |
| **Subagents**   | Jul 2025 | Isolated AI workers with custom prompts, tools, models        |
| **Hooks**       | Sep 2025 | Event-driven automation (pre/post tool calls, session events) |
| **Plugins**     | Oct 2025 | Packaging layer bundling skills + agents + hooks + MCP        |
| **Skills**      | Oct 2025 | Markdown-based prompt injection (replaces "commands")         |
| **Agent Teams** | Feb 2026 | Multi-session collaborative agents with shared task lists     |
| **LSP Servers** | 2025     | Real-time code intelligence (go-to-definition, diagnostics)   |

### 1.2 Plugin Structure

A plugin is a self-contained directory with this layout:

```
my-plugin/
  .claude-plugin/
    plugin.json           # Manifest (name, version, author)
  skills/                 # SKILL.md directories (agent-invokable)
  commands/               # Legacy skill files (same behavior)
  agents/                 # Subagent markdown definitions
  hooks/
    hooks.json            # Event handlers
  .mcp.json               # MCP server configurations
  .lsp.json               # LSP server configurations
  settings.json           # Default settings (e.g., main agent)
  scripts/                # Helper scripts for hooks/skills
```

Key rules:

- Only `plugin.json` goes inside `.claude-plugin/`. Everything else lives at the plugin root.
- Plugin skills are namespaced: `/plugin-name:skill-name`.
- Paths must be relative, starting with `./`.
- `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` are available for path references.
- Plugins are cached to `~/.claude/plugins/cache/` for security. No path traversal outside plugin root.

### 1.3 Skills Architecture

Skills are the primary extensibility mechanism. They operate through a **meta-tool architecture** where a single "Skill" tool dispatches to individual skills based on Claude's language understanding (no algorithmic routing).

**How skills load:**

1. Skill descriptions are embedded in the Skill tool's prompt (not the system prompt)
2. Claude matches user intent to skill descriptions through native reasoning
3. On invocation, full SKILL.md content is injected as `isMeta: true` user messages
4. Tool permissions and model are modified for the skill's duration

**SKILL.md format:**

```yaml
---
name: my-skill
description: What this does and when to use it
disable-model-invocation: true # User-only (no auto-invoke)
user-invocable: false # Agent-only (hidden from / menu)
allowed-tools: Read, Grep, Bash(npm *)
model: sonnet
context: fork # Run in isolated subagent
agent: Explore # Which subagent type for fork
---
Instructions for Claude when this skill is active.

Supports $ARGUMENTS, $ARGUMENTS[0], ${CLAUDE_SESSION_ID}, ${CLAUDE_SKILL_DIR}.
Supports !`shell commands` for dynamic context injection.
```

**Progressive disclosure pattern:**

- Only descriptions loaded at session start (2% of context window budget)
- Full skill content loads only on invocation
- Supporting files in skill directory loaded on demand via Read tool

### 1.4 Subagents

Subagents are isolated AI instances with custom system prompts, tool access, and models. They run in their own context window and return results to the caller.

**Key properties:**

- Cannot spawn other subagents (no nesting)
- Support `memory` field for persistent cross-session learning
- Support `isolation: worktree` for git-isolated work
- Support `background: true` for concurrent execution
- Support `hooks` for lifecycle validation
- Support `skills` to preload skill content at startup
- Support `mcpServers` to scope MCP servers to specific agents

**Built-in subagents:** Explore (Haiku, read-only), Plan (inherited model, read-only), general-purpose (inherited model, all tools), Bash, Claude Code Guide.

**Agent markdown format:**

```yaml
---
name: my-agent
description: When Claude should delegate to this agent
tools: Read, Grep, Glob, Bash
disallowedTools: Write, Edit
model: sonnet
permissionMode: default
maxTurns: 50
skills: [api-conventions, error-handling]
memory: user
---
System prompt for the agent. This replaces the default Claude Code system prompt.
```

### 1.5 Agent Teams (Experimental)

Agent Teams coordinate multiple independent Claude Code sessions:

- One session acts as **lead**, others as **teammates**
- Teammates have their own context windows and can communicate directly
- Shared task list with dependency tracking and file-lock-based claiming
- Communication via mailbox (message, broadcast)
- Hooks: `TeammateIdle`, `TaskCompleted` for quality gates

Best for: parallel research, competing hypotheses, cross-layer coordination.
Not for: sequential tasks, same-file edits, dependency-heavy work.

### 1.6 Hooks System

Hooks are event handlers that fire at specific lifecycle points.

**Hook event categories:**

| Category          | Events                                                                   |
| ----------------- | ------------------------------------------------------------------------ |
| Session lifecycle | `SessionStart`, `SessionEnd`, `PreCompact`, `PostCompact`                |
| User interaction  | `UserPromptSubmit`, `Notification`, `Elicitation`, `ElicitationResult`   |
| Tool execution    | `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`   |
| Agent lifecycle   | `SubagentStart`, `SubagentStop`, `Stop`, `TeammateIdle`, `TaskCompleted` |
| Configuration     | `InstructionsLoaded`, `ConfigChange`                                     |
| Worktree          | `WorktreeCreate`, `WorktreeRemove`                                       |

**Hook handler types:**

- `command`: Shell script (JSON stdin, exit code control)
- `http`: POST to endpoint (JSON body/response)
- `prompt`: LLM evaluation (fast model, structured output)
- `agent`: Agentic verifier with tool access

**Exit code semantics:**

- `0`: Success, stdout parsed as JSON
- `2`: Blocking error (blocks tool call, denies permission, prevents stop)
- Other: Non-blocking error (logged, execution continues)

---

## 2. Multi-Agent Orchestration Patterns

### 2.1 Anthropic's Canonical Patterns

From Anthropic's "Building Effective Agents" guide, five composable workflow patterns:

**1. Prompt Chaining**: Sequential LLM calls, each processing the previous output.

- Best for: fixed subtask decomposition, trading latency for accuracy
- Add programmatic "gates" between steps to verify progress

**2. Routing**: Classify input, direct to specialized handlers.

- Best for: distinct task categories requiring different approaches
- Prevents optimization for one type from degrading others

**3. Parallelization**: Multiple simultaneous LLM calls with programmatic aggregation.

- **Sectioning**: independent subtasks in parallel
- **Voting**: identical tasks for diverse perspectives
- Best for: speed or confidence through multiple viewpoints

**4. Orchestrator-Workers**: Central LLM breaks tasks into dynamic subtasks, delegates to workers, synthesizes.

- Key difference from parallelization: subtasks are not predefined
- Best for: unpredictable problems (multi-file code changes, diverse search)

**5. Evaluator-Optimizer**: Generator + evaluator in a refinement loop.

- Best for: clear evaluation criteria, iterative quality improvement
- Requires measurable feedback mechanism

### 2.2 The Complexity Ladder

Anthropic's hierarchy for when to add complexity:

```
1. Single optimized LLM call (usually sufficient)
2. + Retrieval and in-context examples
3. + Workflows for predictable, well-defined tasks
4. + Agents only for genuinely open-ended problems
```

"Start with simple prompts, optimize them with comprehensive evaluation, and add multi-step agentic systems only when simpler solutions fall short."

### 2.3 Framework Landscape (2025-2026)

| Framework             | Architecture                              | Best For                                      |
| --------------------- | ----------------------------------------- | --------------------------------------------- |
| **LangGraph**         | Graph-based workflows, checkpointed state | Maximum control, compliance, production-grade |
| **CrewAI**            | Role-based agent coordination             | Rapid development, intuitive abstractions     |
| **AutoGen**           | Conversational multi-agent                | Dynamic role-playing, flexible dialogue       |
| **OpenAI Agents SDK** | Handoff-based routing                     | OpenAI ecosystem integration                  |
| **Claude Agent SDK**  | Tool-use loops with Anthropic models      | Direct Claude integration                     |

Key differentiators: orchestration model (graph vs. role vs. swarm), state management (checkpointed vs. ephemeral vs. event-sourced), communication (handoffs vs. shared memory vs. message queues).

### 2.4 State Management Across Agents

Three proven approaches:

1. **Shared file system**: Agents read/write to common files (Manus pattern)
2. **Message passing**: Agents communicate results, not shared state
3. **Centralized state store**: Single source of truth with agent access

**Manus lesson**: "Share memory by communicating, don't communicate by sharing memory." Each agent should see minimum required context.

### 2.5 Error Handling in Multi-Agent Systems

**Keep failures visible**: Retain failed actions and stack traces in context so models can update internal beliefs and avoid repeating mistakes. "Error recovery is one of the clearest indicators of true agentic behavior."

**Recovery patterns:**

- Retry with modified approach (not blind retry)
- Escalate to parent/orchestrator with diagnostic info
- Fall back to simpler strategy
- Checkpoint before risky operations

---

## 3. MCP (Model Context Protocol) Best Practices

### 3.1 Tool Design Principles

**Single responsibility**: Each MCP server should have one clear, well-defined purpose.

**Tool documentation as API design**: Treat tool definitions like docstrings for junior developers:

- Include example usage
- Detail edge cases and input format requirements
- Clarify boundaries between similar tools
- Make usage obvious

**Granularity guidelines:**

- Too fine-grained: excessive tool calls, wasted tokens on orchestration
- Too coarse-grained: inflexible, hard to compose, unclear parameters
- Right-sized: each tool does one thing well, composable for complex workflows

**Output schemas** (Nov 2025 spec): Allow clients to know tool output shapes ahead of time, improving token efficiency and enabling structured data flow.

### 3.2 Server Architecture

**Transport**: Streamable HTTP (Nov 2025) replaces SSE, supports chunked transfer encoding, works on serverless (Lambda).

**Authorization**: OAuth 2.1 with incremental scope negotiation. Resource Indicators (RFC 8707) scope tokens to specific servers.

**Stateless design**: Servers should be stateless where possible; use external storage for persistence.

### 3.3 Resource Management

MCP resources (URIs exposing data) complement tools:

- Use resources for read-only data access
- Use tools for actions with side effects
- Resources support templates for parameterized access

### 3.4 MythxEngine's Current Pattern

The existing MCP server at `packages/mcp-server/` demonstrates good practices:

- Transport-agnostic shared tools in `packages/tools/`
- `toMCPTools()` adapter converts shared tools to MCP format
- Dependency injection for session management, world packs, rules context
- Same tool logic works across MCP and LangGraph
- 116 tools organized by domain (dice, combat, characters, etc.)

**Potential concern**: 116 tools is at the upper boundary of what models handle well. Consider tool masking or dynamic availability based on context.

---

## 4. Skill & Prompt Engineering for Agent Systems

### 4.1 System Prompt Strategy

From Anthropic's context engineering guide, the "Goldilocks zone":

**Avoid brittle over-specification**: Don't hardcode complex logic attempting to control exact behavior. Creates maintenance burden and fragility.

**Avoid vague under-specification**: Don't provide generalized guidance assuming shared context.

**Optimal**: Present ideas at the "right altitude"---specific enough to guide effectively, flexible enough to provide strong heuristics.

**Structure**: Organize into distinct sections using markdown headers:

- Background/role information
- Core instructions
- Tool usage guidance
- Output format expectations

### 4.2 Context Management Strategies

Four core strategies (from context engineering literature):

1. **Write Context**: Persist information outside the context window (scratchpads, memory files, todo.md)
2. **Select Context**: Retrieve only relevant information (just-in-time loading)
3. **Compress Context**: Summarize or trim to save space (compaction)
4. **Isolate Context**: Use multi-agent systems to separate concerns (subagents)

### 4.3 The Attention Recitation Pattern (from Manus)

For long-running tasks (~50+ tool calls), maintain a `todo.md` file updated throughout execution. This "recites objectives into the end of the context," pushing plans into the model's recent attention span, avoiding the "lost-in-the-middle" problem without architectural changes.

### 4.4 Skill Composition Patterns

Five core patterns for building effective skills:

| Pattern                     | Use Case                                               |
| --------------------------- | ------------------------------------------------------ |
| **Script Automation**       | Complex multi-step operations delegated to Python/Bash |
| **Read-Process-Write**      | File transformations following specifications          |
| **Search-Analyze-Report**   | Pattern finding, context reading, structured output    |
| **Command Chain Execution** | Dependent sequences (CI/CD-like workflows)             |
| **Wizard-Style Multi-Step** | Guided processes with user confirmation between phases |

### 4.5 Keeping Prompts Maintainable

- Keep SKILL.md under 500 lines; move detailed reference to separate files
- Use progressive disclosure: description -> full instructions -> supporting files
- Reference supporting files from SKILL.md so Claude knows when to load them
- Avoid few-shot examples that cause pattern brittleness (Manus lesson)
- Include structured variation to prevent drift on repetitive tasks

### 4.6 KV-Cache Optimization (Production Insight from Manus)

KV-cache hit rate is the most important production metric:

- Maintain stable prompt prefixes (no timestamps that invalidate caches)
- Implement append-only context (don't modify prior actions)
- Use deterministic serialization (stable JSON key ordering)
- Tool masking via logit manipulation beats dynamic tool removal (which breaks caches)

---

## 5. Preventing Fragmentation & Tool Bloat

### 5.1 The Tool Bloat Problem

Providing an LLM with 100+ tools leads to:

- **Context confusion**: model hallucinates parameters or calls wrong tools
- **Decision paralysis**: ambiguous boundaries between similar tools
- **Token waste**: tool descriptions consume context budget

**Rule of thumb**: "If a human engineer can't definitively say which tool should be used in a given situation, an AI agent can't be expected to do better."

### 5.2 Strategies for Managing Tool Growth

**1. Domain-Based Grouping**: Organize tools by functional domain (your current pattern in `packages/tools/src/`). This helps both humans and agents navigate the space.

**2. Tool Masking**: Rather than removing tools, mask unavailability based on context. Manus uses token logit masking; Claude Code uses `allowed-tools` in skills and subagents. The model always knows tools exist but can't call masked ones.

**3. Tiered Access**: Expose different tool sets to different agents:

- Explore agent: read-only tools only
- Content generator: generation + save tools only
- Full agent: everything

**4. Just-In-Time Tool Discovery**: Don't expose all tools upfront. Let agents discover tools through a meta-tool or tool registry when they need specific capabilities.

**5. Tool Consolidation**: When two tools are almost always used together, consider combining them. When a tool has many optional parameters that create confusion, consider splitting it.

### 5.3 Cohesion Patterns

What makes agent systems cohesive vs. fragmented:

**Cohesive systems have:**

- Clear domain boundaries between plugins/agents
- Shared vocabulary and conventions across all components
- Predictable patterns (every agent follows the same input/output contract)
- Single source of truth for shared state
- Progressive disclosure of complexity

**Fragmented systems have:**

- Overlapping responsibilities between agents/tools
- Inconsistent naming/conventions across components
- Agents that need to understand other agents' internals
- State scattered across multiple stores
- All complexity exposed at once

### 5.4 The Plugin Boundary Principle

Each plugin should be:

- **Self-contained**: all dependencies bundled or declared
- **Non-overlapping**: clear boundaries with other plugins
- **Purpose-specific**: one clear reason to install it
- **Progressively disclosed**: minimal context overhead when inactive

The MythxEngine `automaker` and `world-builder` plugins demonstrate good separation: automaker handles project management/orchestration, world-builder handles RPG content creation.

---

## 6. Real-World Examples & Production Patterns

### 6.1 Manus Architecture Lessons

Manus (a production AI agent system) provides several validated patterns:

1. **File system as memory**: Unlimited, persistent, agent-operable storage outside token limits
2. **Todo.md as attention anchor**: Regularly updated task file pushes objectives into recent attention
3. **Append-only context**: Never modify prior actions (preserves KV-cache)
4. **Error visibility**: Keep failures in context for model self-correction
5. **Tool masking over removal**: State machines control tool availability without breaking caches
6. **Controlled variation**: Small structured randomness prevents pattern drift

### 6.2 Claude Code's Own Architecture

Claude Code itself demonstrates best practices:

- **Bundled skills** (`/batch`, `/simplify`, `/debug`): complex orchestration via prompt + agent spawning
- **Built-in subagents**: Explore (fast/cheap), Plan (read-only), general-purpose (full capability)
- **Hook system**: event-driven validation without modifying core logic
- **Progressive skill loading**: descriptions in context, full content on-demand
- **Worktree isolation**: parallel work in separate git worktrees

### 6.3 Production Multi-Agent Patterns

**Validated architectures from frameworks:**

- **LangGraph**: Graph-based state machines with checkpointed state. Nodes are agent functions, edges are transitions. Supports conditional routing, parallel branches, and human-in-the-loop.

- **CrewAI**: Role-based agents with process patterns (sequential, hierarchical). Each agent has a role, goal, and backstory. Tasks define expected output.

- **Agent Teams** (Claude Code): Shared task list, direct messaging, lead-teammate hierarchy. Self-coordinating with quality gate hooks.

### 6.4 Reference Implementations

| Repository                                                                                            | What It Demonstrates                      |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| [anthropics/claude-code](https://github.com/anthropics/claude-code/blob/main/plugins/README.md)       | Official plugin structure, example plugin |
| [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official)           | Anthropic-managed plugin directory        |
| [steipete/claude-code-mcp](https://github.com/steipete/claude-code-mcp)                               | Claude Code as one-shot MCP server        |
| [VoltAgent/awesome-agent-skills](https://github.com/VoltAgent/awesome-agent-skills)                   | 500+ agent skills collection              |
| [VoltAgent/awesome-claude-code-subagents](https://github.com/VoltAgent/awesome-claude-code-subagents) | 100+ specialized subagent definitions     |
| [hesreallyhim/awesome-claude-code](https://github.com/hesreallyhim/awesome-claude-code)               | Curated skills, hooks, plugins list       |

---

## 7. Recommendations for MythxEngine

Based on this research, here are specific recommendations for the MythxEngine codebase:

### 7.1 Plugin Architecture Improvements

**Current state**: Two plugins (`automaker`, `world-builder`) with good domain separation. The `automaker` plugin references an MCP server; `world-builder` uses RPG MCP tools via the `mcp__rpg__` prefix.

**Recommendations:**

1. **Migrate `commands/` to `skills/`**: Both plugins still use `commands/` directory. While these work, migrating to `skills/` with `SKILL.md` format enables progressive disclosure, supporting files, and agent auto-invocation based on descriptions.

2. **Add `settings.json` with default agent**: For the `world-builder` plugin, setting a default agent (e.g., `content-generator`) would streamline the world-building workflow when the plugin is active.

3. **Scope MCP servers to specific subagents**: The `content-generator` agent lists specific MCP tools in `allowed-tools`. Consider using the `mcpServers` frontmatter field to make the RPG MCP server only visible to world-builder agents, reducing tool noise in other contexts.

4. **Add persistent memory to key agents**: The `content-generator` and `deep-roleplay` agents would benefit from `memory: project` to learn world-specific patterns, tone, and naming conventions across sessions.

### 7.2 Tool Bloat Management

**Current state**: 116 MCP tools across 20+ domains. This is at the upper boundary.

**Recommendations:**

1. **Context-aware tool masking**: Use skills with `allowed-tools` to expose only relevant tool subsets. A "combat mode" skill would expose only combat + dice + character tools. A "world building" skill would expose only generation + world pack tools.

2. **Tool consolidation candidates**: Review tools that are almost always used together. For example, `roll_test` already combines dice + position/effect, which is good. Look for similar consolidation opportunities in the 14 world pack tools.

3. **Tiered agent access**: Define subagents with strict tool scoping:
   - `world-researcher`: read-only world pack tools (get*\*, load*\_, list\_\_)
   - `combat-manager`: combat + dice + character update tools
   - `world-builder`: generation + save + assemble tools
   - `session-manager`: session + player + time tools

### 7.3 Context Engineering

1. **Adopt the todo.md pattern**: For long world generation sessions (which can involve 50+ tool calls), have the world-builder agent maintain a progress file tracking what's been generated, what's pending, and cross-reference integrity.

2. **Use compaction-friendly tool output**: Large tool outputs (world pack data, generation results) should be structured so compaction preserves key identifiers while dropping verbose content.

3. **Leverage subagent isolation**: The content-generator agent pattern is correct---it isolates verbose generation work in a clean context. Extend this pattern to other domains.

### 7.4 Cohesion Strategies

1. **Shared agent contract**: Define a standard structure for all agent markdown files:
   - Always include: `name`, `description`, `tools`, `model`
   - Standard sections: Input, Workflow, Output, Quality Guidelines
   - Consistent naming: `domain-action` (e.g., `world-generator`, `combat-manager`)

2. **Cross-plugin conventions**: Create a shared conventions doc that all plugins reference:
   - ID format standards (e.g., `archetype:slug`)
   - Error reporting format
   - Output summary format

3. **Hook-based quality gates**: Add PostToolUse hooks for validation:
   - After `save_generation_result`: validate schema compliance
   - After combat tools: verify state consistency
   - After world pack assembly: run validation automatically

### 7.5 Production Readiness

1. **Enable LSP integration**: Install the TypeScript LSP plugin for Claude Code sessions working on the codebase. This gives Claude real-time type diagnostics after edits.

2. **Add SessionStart hooks**: Initialize common context (current project state, active sessions) at session start rather than requiring manual context loading.

3. **Implement the dual-plugin pattern**: Keep `automaker` (project orchestration) and `world-builder` (content creation) as separate concerns, but add a thin `mythx-core` plugin with shared skills (conventions, coding standards) that both can reference.

---

## Sources

### Official Documentation

- [Claude Code - Create Plugins](https://code.claude.com/docs/en/plugins)
- [Claude Code - Plugins Reference](https://code.claude.com/docs/en/plugins-reference)
- [Claude Code - Skills](https://code.claude.com/docs/en/skills)
- [Claude Code - Subagents](https://code.claude.com/docs/en/sub-agents)
- [Claude Code - Hooks](https://code.claude.com/docs/en/hooks)
- [Claude Code - Agent Teams](https://code.claude.com/docs/en/agent-teams)
- [MCP Specification (Nov 2025)](https://modelcontextprotocol.io/specification/2025-11-25)

### Anthropic Engineering

- [Building Effective AI Agents](https://www.anthropic.com/research/building-effective-agents)
- [Effective Context Engineering for AI Agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Anthropic Cookbook - Orchestrator Workers](https://github.com/anthropics/anthropic-cookbook/blob/main/patterns/agents/orchestrator_workers.ipynb)

### Community & Industry

- [Context Engineering for AI Agents: Lessons from Manus](https://manus.im/blog/Context-Engineering-for-AI-Agents-Lessons-from-Building-Manus)
- [Claude Agent Skills: A First Principles Deep Dive](https://leehanchung.github.io/blogs/2025/10/26/claude-skills-deep-dive/)
- [MCP Best Practices Architecture Guide](https://modelcontextprotocol.info/docs/best-practices/)
- [Context Engineering Guide (PromptingGuide.ai)](https://www.promptingguide.ai/guides/context-engineering-guide)

### Framework Comparisons

- [LangGraph vs CrewAI vs AutoGen (DEV Community)](https://dev.to/pockit_tools/langgraph-vs-crewai-vs-autogen-the-complete-multi-agent-ai-orchestration-guide-for-2026-2d63)
- [DataCamp: CrewAI vs LangGraph vs AutoGen](https://www.datacamp.com/tutorial/crewai-vs-langgraph-vs-autogen)

### Example Repositories

- [awesome-claude-code](https://github.com/hesreallyhim/awesome-claude-code)
- [awesome-agent-skills (500+)](https://github.com/VoltAgent/awesome-agent-skills)
- [awesome-claude-code-subagents (100+)](https://github.com/VoltAgent/awesome-claude-code-subagents)
- [claude-plugins-official](https://github.com/anthropics/claude-plugins-official)
- [claude-code-mcp](https://github.com/steipete/claude-code-mcp)
