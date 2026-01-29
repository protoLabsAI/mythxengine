# Prompt Engineering Guide

This directory contains documentation for working with prompts in the RPG MCP system.

## Contents

| Document | Description |
|----------|-------------|
| [Langfuse Setup](./langfuse-setup.md) | How to set up Langfuse for prompt management and tracing |
| [Langfuse Workflow](./langfuse-workflow.md) | Day-to-day workflow for editing and testing prompts |
| [Prompt Writing Guide](./prompt-writing-guide.md) | Best practices for writing effective prompts |
| [RPG MCP Prompts](./rpg-mcp-prompts.md) | Specific guidance for our RPG agent prompts |

## Quick Start

### Development (No Langfuse)

The prompts package works without Langfuse credentials by using local markdown files as fallback:

```bash
cd packages/prompts
pnpm build
pnpm test:prompt
```

### Production (With Langfuse)

1. Create a Langfuse account at [cloud.langfuse.com](https://cloud.langfuse.com)
2. Create a project and get your API keys
3. Set environment variables:
   ```bash
   export LANGFUSE_PUBLIC_KEY="pk-..."
   export LANGFUSE_SECRET_KEY="sk-..."
   ```
4. Upload prompts to Langfuse (see [Langfuse Setup](./langfuse-setup.md))

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    Agent Code                            │
│                                                          │
│  executeTrackedPrompt({                                  │
│    promptName: 'RPG MCP Game Master System',            │
│    variables: { SESSION_ID, PLAYER_ACTION, ... },       │
│    model: chatModel,                                     │
│  })                                                      │
└─────────────────────┬───────────────────────────────────┘
                      │
                      ▼
┌─────────────────────────────────────────────────────────┐
│              langfuse-executor.ts                        │
│                                                          │
│  1. Try Langfuse for prompt template                    │
│  2. Fall back to local markdown if unavailable          │
│  3. Compile template with variables                      │
│  4. Invoke model                                         │
│  5. Track execution in Langfuse (if available)          │
└─────────────────────────────────────────────────────────┘
                      │
          ┌───────────┴───────────┐
          ▼                       ▼
┌─────────────────┐     ┌─────────────────┐
│    Langfuse     │     │  Local Markdown │
│   (Production)  │     │  (Development)  │
│                 │     │                 │
│ - Versioning    │     │ src/raw/*.md    │
│ - A/B Testing   │     │                 │
│ - Tracing       │     │                 │
│ - Analytics     │     │                 │
└─────────────────┘     └─────────────────┘
```

## Package Structure

```
packages/prompts/
├── src/
│   ├── raw/                    # Local markdown prompts (source of truth)
│   │   ├── world-creator/
│   │   ├── game-master/
│   │   └── shared/
│   ├── generated/              # Auto-generated types from Langfuse
│   ├── langfuse-executor.ts    # Core execution logic
│   ├── types.ts                # TypeScript interfaces
│   └── index.ts                # Package exports
├── scripts/
│   ├── generate-prompt-types.ts  # Codegen script
│   └── test-prompt.ts            # Interactive testing
└── package.json
```
