# @mythxengine/prompts

RPG MCP agent prompts with Langfuse integration and local markdown fallbacks.

## Overview

This package provides prompt management for the RPG MCP system:

- **Local markdown prompts** in `src/raw/` - Source of truth for prompts
- **Langfuse integration** - Optional cloud-hosted prompt versioning
- **Type-safe prompt loading** - Generated types for all prompts
- **Automatic codegen** - Types regenerated on build

## Usage

```typescript
import { getRawPrompt, PromptName } from "@mythxengine/prompts";

// Load a prompt by name
const systemPrompt = await getRawPrompt(PromptName.FrameGm);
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
│   ├── frame/                    # The frame-loop GM prompt (the only GM turn path)
│   │   └── gm.md                 # Frame GM — direct narration per turn
│   ├── deep-agent/               # LangGraph world-gen + phase prompts
│   │   ├── world-generator.md        # World gen content subagent
│   │   ├── world-gen-coordinator.md  # World gen orchestrator
│   │   ├── phase-session-selection.md  # Session-selection phase prompt
│   │   ├── tone-guidance.md          # Shared tone template
│   │   └── auto-mode.md              # Autonomous play mode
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

- Use kebab-case: `world-generator.md`, `phase-session-selection.md`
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
2. **Prefer XML over JSON for structured output** - See [Output Format](#output-format-xml-vs-json) below
3. **Include examples** - Show concrete input/output examples when helpful
4. **Use markdown tables** - For mapping content types to tools
5. **Keep it focused** - Each prompt should have a single responsibility
6. **Reference IDs correctly** - Document ID formats (e.g., `archetype:slug`)

### Output Format: XML vs JSON

**Prefer XML semantic output over full JSON** for prompts that generate structured content.

#### Why XML?

1. **Faster generation** - LLMs naturally produce XML-like structures with less computation
2. **Lower error rates** - Tag-based boundaries are more reliable than JSON nesting/escaping
3. **Semantic clarity** - Tags like `<description>`, `<abilities>` are self-documenting
4. **Graceful fallbacks** - Parser can extract partial data if wrapper tags are missing
5. **Better streaming** - Can process content incrementally as tags close

#### XML Output Structure

Use nested XML tags with semantic names:

```xml
<archetypes>
<archetype>
<id>archetype:shadow-dancer</id>
<name>Shadow Dancer</name>
<tagline>Master of darkness and misdirection</tagline>
<role>striker</role>
<abilities>
<str>-1</str><agi>2</agi><wit>1</wit><con>0</con>
</abilities>
<hp_base>6</hp_base>
<starting_gear>
<item>Obsidian daggers</item>
<item>Smoke bombs (3)</item>
</starting_gear>
<special_ability>
<name>Shadow Step</name>
<description>Once per encounter, teleport to any shadow within 30 feet.</description>
</special_ability>
</archetype>
</archetypes>
```

#### Prompt Template

When writing prompts that expect structured output:

```markdown
## Output Format

Your response must use XML tags. Output ONLY valid XML, no markdown or explanation.

<content_type>
<item>
<id>type:slug-name</id>
<name>Display Name</name>
<description>Detailed description...</description>

<!-- additional fields -->
</item>
<!-- repeat for each item -->
</content_type>
```

#### Guidelines

1. **Use lowercase tag names** with underscores: `<special_ability>`, `<hp_base>`
2. **Wrap collections in plural tags**: `<archetypes>` containing `<archetype>` items
3. **Keep values as plain text** - No nested JSON unless absolutely necessary
4. **Use repeating tags for lists**: Multiple `<item>` tags, not comma-separated values
5. **Include ID tags** for cross-references: `<id>monster:goblin-scout</id>`

#### Parser Location

XML parsers live in `@mythxengine/tools`:

- Base utilities: `packages/tools/src/generation/xml-parser.ts`
- Content parsers: `packages/tools/src/generation/parsers/*.ts`

#### When to Use JSON

JSON is still appropriate for:

- Simple key-value responses with no nesting
- Tool call parameters (Zod schemas handle validation)
- Internal data structures not generated by LLMs

#### Reference Examples

- **Campaign generation**: `comps/RPGA/packages/rpga-prompts/src/raw/campaign-gen.md`
- **XML parser**: `comps/content-creation-system/packages/agent/src/xml-parser.ts`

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
