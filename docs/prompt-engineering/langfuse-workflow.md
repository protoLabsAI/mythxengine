# Langfuse Workflow Guide

This guide covers the day-to-day workflow for working with prompts using Langfuse.

## Development Workflow

### Local Development (Without Langfuse)

For quick iteration, work directly with local markdown files:

```
1. Edit src/raw/**/*.md
2. Run pnpm test:prompt to verify
3. Commit changes
```

The local files are the source of truth. Langfuse is used for production tracking and A/B testing.

### Production Workflow (With Langfuse)

```
1. Edit prompt in Langfuse Dashboard
2. Test with specific label (e.g., "staging")
3. Promote to "production" label
4. Sync changes back to local markdown
```

## Prompt Lifecycle

### 1. Creating a New Prompt

**Local First:**
```bash
# Create the markdown file
touch packages/prompts/src/raw/game-master/new-prompt.md

# Edit with your content
# Include {{VARIABLE_NAME}} placeholders

# Update FILE_MAP in langfuse-executor.ts
const FILE_MAP = {
  // ...existing prompts
  'RPG MCP New Prompt': resolve(__dirname, './raw/game-master/new-prompt.md'),
};

# Update generated/prompt-names.ts or run codegen
```

**Then Upload to Langfuse:**
1. Go to Langfuse Dashboard → Prompts → New Prompt
2. Name: `RPG MCP New Prompt`
3. Paste content from markdown
4. Add tags: `rpg-mcp`, `game-master`
5. Add label: `production`

### 2. Editing an Existing Prompt

**Option A: Edit in Langfuse (Recommended for Production)**

1. Go to Langfuse Dashboard → Prompts
2. Find your prompt
3. Click "Edit"
4. Make changes
5. Save (creates new version automatically)
6. Test with staging label first
7. Apply production label when ready

**Option B: Edit Local Markdown (Development)**

1. Edit the `.md` file
2. Run tests: `pnpm test`
3. Commit changes
4. Upload to Langfuse when ready

### 3. Testing Prompt Changes

**Using Labels for Staged Rollout:**

```typescript
// In your agent code, you can specify a label
const prompt = await langfuse.getPrompt('RPG MCP Game Master System', {
  label: 'staging', // or 'production'
});
```

**A/B Testing:**

Langfuse supports percentage-based rollouts:
1. Create two versions of a prompt
2. Set up experiment in Langfuse
3. Analyze results in Analytics

### 4. Version Management

Langfuse automatically versions prompts:

- Each save creates a new version
- Versions are immutable
- Labels point to specific versions
- You can roll back by changing label targets

**Viewing Version History:**
1. Go to prompt in Langfuse
2. Click "Versions" tab
3. Compare versions
4. Click "Apply Label" to promote a version

## Tracing and Debugging

### Understanding Traces

When `executeTrackedPrompt` runs, it creates a trace with:

```
Trace: "RPG MCP Game Master System"
├── metadata
│   ├── promptName
│   ├── promptVersion
│   └── custom metadata
├── generation: "llm-call"
│   ├── input (compiled prompt)
│   ├── output (model response)
│   └── usage (tokens)
└── output (final result)
```

### Finding Traces

1. Go to Langfuse Dashboard → Traces
2. Filter by:
   - Trace name
   - Date range
   - User ID (if set)
   - Tags

### Debugging Failed Prompts

1. Find the trace for the failed execution
2. Expand the generation to see:
   - The exact prompt sent to the model
   - The model's response
   - Any errors
3. Check for:
   - Unreplaced variables (e.g., `{{MISSING_VAR}}`)
   - Malformed output
   - Token limits exceeded

### Analyzing Performance

**In Langfuse Analytics:**
- Average latency per prompt
- Token usage trends
- Error rates
- Cost estimates

## Syncing Between Local and Langfuse

### Download from Langfuse

```typescript
// Script to download prompts from Langfuse
import { Langfuse } from 'langfuse';
import { writeFileSync } from 'fs';

const langfuse = new Langfuse({
  publicKey: process.env.LANGFUSE_PUBLIC_KEY,
  secretKey: process.env.LANGFUSE_SECRET_KEY,
});

const prompt = await langfuse.getPrompt('RPG MCP Game Master System');
writeFileSync('src/raw/game-master/system.md', prompt.prompt);
```

### Upload to Langfuse

```typescript
// Script to upload prompts to Langfuse
import { Langfuse } from 'langfuse';
import { readFileSync } from 'fs';

const langfuse = new Langfuse({
  publicKey: process.env.LANGFUSE_PUBLIC_KEY,
  secretKey: process.env.LANGFUSE_SECRET_KEY,
});

// Note: This creates a new version, doesn't overwrite
await langfuse.createPrompt({
  name: 'RPG MCP Game Master System',
  prompt: readFileSync('src/raw/game-master/system.md', 'utf-8'),
  labels: ['staging'], // Start with staging, promote later
});
```

## Best Practices

### 1. Use Meaningful Commit Messages

When updating prompts, describe:
- What changed
- Why it changed
- Expected impact

```
feat(prompts): improve combat narration variety

- Add more attack verbs
- Include environmental interactions
- Reduce repetitive patterns

Tested with 50 combat rounds, shows 40% more varied descriptions.
```

### 2. Test Before Deploying

Always test prompt changes:
```bash
# Run unit tests
pnpm test

# Run interactive test
pnpm test:prompt

# Test with real model (if configured)
pnpm test:prompt --live
```

### 3. Monitor After Changes

After deploying prompt changes:
1. Watch error rates in Langfuse
2. Check latency trends
3. Review sample outputs
4. Gather user feedback

### 4. Document Prompt Changes

Keep a changelog for significant prompt updates:

```markdown
## Prompt Changelog

### 2024-01-28
- **Game Master System v3**: Added explicit forbidden actions section
- **Combat Narration v2**: Expanded vocabulary, added condition descriptions

### 2024-01-20
- **World Creator System v2**: Added quality checklist, improved workflow
```

### 5. Keep Prompts in Sync

Establish a workflow for keeping local and Langfuse in sync:

```
Production: Langfuse is authoritative
Development: Local markdown is authoritative
Sync: Weekly or after major changes
```
