# @rpg-mcp/prompts

RPG MCP agent prompts with Langfuse integration and local markdown fallbacks.

## Overview

This package provides prompt management for the RPG MCP system:

- **Local markdown prompts** in `src/raw/` - Source of truth for prompts
- **Langfuse integration** - Optional cloud-hosted prompt versioning
- **Type-safe prompt loading** - Generated types for all prompts
- **Automatic codegen** - Types regenerated on build

## Usage

```typescript
import { getRawPrompt, PromptName } from "@rpg-mcp/prompts";

// Load a prompt by name
const systemPrompt = await getRawPrompt(PromptName.DeepAgentSystem);
```

## Commands

```bash
# Build the package (runs codegen first)
pnpm build

# Regenerate prompt types manually
pnpm codegen

# Run tests
pnpm test
```

## Directory Structure

```
src/
├── raw/                          # Markdown prompt files
│   ├── deep-agent/               # LangGraph agent prompts
│   │   ├── system.md             # Main agent system prompt
│   │   ├── ai-player.md          # AI player subagent
│   │   ├── combat-resolver.md    # Combat resolution subagent
│   │   ├── content-generator.md  # World gen content subagent
│   │   ├── world-gen-coordinator.md  # World gen orchestrator
│   │   ├── phase-*.md            # Game phase prompts
│   │   └── ...
│   ├── game-master/              # GM narrative prompts
│   │   ├── system.md
│   │   ├── action-resolution.md
│   │   └── combat-narration.md
│   ├── world-creator/            # World creation prompts
│   │   ├── system.md
│   │   └── seed-review.md
│   └── shared/                   # Shared prompt fragments
│       └── tone-guide.md
├── generated/                    # Auto-generated types
│   └── prompt-names.ts           # PromptName enum
├── langfuse-executor.ts          # Prompt loading logic
├── types.ts                      # Type definitions
└── index.ts                      # Package exports
```

## Prompt Guidelines

### File Naming

- Use kebab-case: `content-generator.md`, `phase-gameplay.md`
- Group by agent/subsystem in subdirectories
- Prefix phase-specific prompts with `phase-`

### Prompt Structure

Prompts should follow this general structure:

```markdown
# Prompt Title

Brief description of the prompt's purpose.

## Input

What the agent receives:
- Context variables
- Available tools
- Session state

## Workflow

Step-by-step instructions for the agent.

### Step 1: Description
Details about what to do...

### Step 2: Description
Details about what to do...

## Guidelines

1. **Guideline name** - explanation
2. **Another guideline** - explanation

## Examples (optional)

Concrete examples of expected behavior.
```

### Best Practices

1. **Be explicit about tools** - List exactly which tools the agent should use
2. **Define output format** - Specify JSON schemas or expected response structure
3. **Include examples** - Show concrete input/output examples when helpful
4. **Use markdown tables** - For mapping content types to tools
5. **Keep it focused** - Each prompt should have a single responsibility
6. **Reference IDs correctly** - Document ID formats (e.g., `archetype:slug`)

### Coordinator vs Subagent Prompts

**Coordinator prompts** (orchestrators):
- Focus on delegation and workflow management
- Reference subagents by name
- Don't perform domain work directly
- Track progress across waves/phases

**Subagent prompts** (workers):
- Perform specific domain tasks
- Use domain-specific tools
- Report results back to coordinator
- Be atomic and focused

### Tool References

When referencing tools in prompts:
- Use exact tool names: `generate_archetypes`, not `generateArchetypes`
- Show example call signatures with parameters
- Explain what each tool returns

### Variable Interpolation

Prompts support runtime variable interpolation:
```markdown
The current session is {{sessionId}}.
Available archetypes: {{archetypeList}}
```

Variables are replaced at runtime via the Langfuse executor or template engine.

## Adding a New Prompt

1. Create the markdown file in the appropriate `src/raw/` subdirectory
2. Run `pnpm codegen` to regenerate types
3. The prompt is now available via `PromptName.YourNewPrompt`

```typescript
// After adding src/raw/deep-agent/my-new-prompt.md
const prompt = await getRawPrompt(PromptName.MyNewPrompt);
```

## Langfuse Integration

When `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` are set:
- Prompts are fetched from Langfuse with versioning
- Local files serve as fallback
- Enables A/B testing and prompt analytics

Without credentials:
- Local markdown files are used directly
- No external dependencies

## Testing

```bash
pnpm test
```

Tests verify:
- All prompts are loadable
- Prompt names match files
- Langfuse executor handles fallbacks
