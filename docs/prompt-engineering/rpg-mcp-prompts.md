# RPG MCP Prompts Reference

This document describes the specific prompts used in the RPG MCP system and guidelines for modifying them.

## Prompt Overview

| Prompt | Purpose | Variables |
|--------|---------|-----------|
| World Creator System | Generate game worlds from seeds | SESSION_ID, CAMPAIGN_SEED, WORLD_TIER |
| Seed Review | Validate campaign seeds | SESSION_ID, CAMPAIGN_SEED, VALIDATION_CONTEXT |
| Game Master System | Run game sessions | SESSION_ID, WORLD_PACK_ID, GAME_STATE, PLAYER_ACTION |
| Action Resolution | Determine how to resolve player actions | SESSION_ID, ACTOR_ID, ACTION_TEXT, CURRENT_SCENE, AVAILABLE_TOOLS |
| Combat Narration | Narrate combat events | SESSION_ID, COMBAT_STATE, LAST_ACTION, COMBATANTS |
| Tone Guide | Reference for narrative voice | (none - reference document) |

## World Creator Prompts

### World Creator System

**Purpose:** Guide an agent through generating a complete game world using MCP tools.

**Key Sections:**
- Role definition and capabilities
- Available tools reference
- Generation workflow (5 phases)
- Quality checklist
- Output format with XML tags

**Variables:**
```typescript
{
  SESSION_ID: string;      // Current session ID
  CAMPAIGN_SEED: string;   // User's campaign concept
  WORLD_TIER: 'small' | 'medium' | 'large';
}
```

**Output Tags:**
- `<scratchpad>` - Internal reasoning
- `<mechanics>` - Tool calls
- `<narration>` - Descriptive text
- `<world_data>` - Structured JSON

**Modification Guidelines:**
- Keep the 5-phase workflow structure
- Update tools section if MCP tools change
- Maintain quality checklist alignment with seed review

### Seed Review

**Purpose:** Analyze and validate campaign seeds before generation.

**Key Sections:**
- Review criteria (5 dimensions)
- Scoring system
- Viability thresholds
- Improvement suggestions

**Variables:**
```typescript
{
  SESSION_ID: string;
  CAMPAIGN_SEED: string;
  VALIDATION_CONTEXT?: string;  // Optional additional context
}
```

**Output Format:**
```json
{
  "scores": { "clarity": 1-5, ... },
  "overall": 1-5,
  "viable": boolean,
  "suggestions": ["..."]
}
```

**Modification Guidelines:**
- Keep scoring system consistent (1-5 scale)
- Viability thresholds should match world creator expectations
- Add new criteria sparingly to avoid over-complexity

## Game Master Prompts

### Game Master System

**Purpose:** Main system prompt for running game sessions.

**Key Sections:**
- Core principles (Fairness, Authority, Agency, Consistency)
- Available tools reference
- Action resolution workflow
- Combat flow
- Tone guidelines
- Forbidden actions

**Variables:**
```typescript
{
  SESSION_ID: string;
  WORLD_PACK_ID: string;
  GAME_STATE: string;      // JSON of current state
  PLAYER_ACTION: string;   // What the player wants to do
}
```

**Output Tags:**
- `<scratchpad>` - GM reasoning (hidden from players)
- `<mechanics>` - Dice rolls, tool calls
- `<narration>` - Player-facing story

**Modification Guidelines:**
- Core principles are foundational - change carefully
- Update tools section when MCP tools change
- Keep tone guidelines in sync with tone-guide.md
- Forbidden actions list is critical for safety

### Action Resolution

**Purpose:** Determine how to resolve a specific player action.

**Key Sections:**
- Resolution categories (auto-success, auto-fail, test required)
- Test parameters (ability, difficulty, modifiers)
- Output format

**Variables:**
```typescript
{
  SESSION_ID: string;
  ACTOR_ID: string;
  ACTION_TEXT: string;
  CURRENT_SCENE: string;
  AVAILABLE_TOOLS: string;
}
```

**Output Format:**
```json
{
  "action_type": "auto_success | auto_fail | test_required",
  "interpretation": "what they're trying to do",
  "test": { "ability": "STR", "difficulty": "STANDARD", ... },
  "stakes": { "on_success": "...", "on_failure": "..." }
}
```

**Modification Guidelines:**
- Keep resolution categories stable for parser compatibility
- Difficulty levels (EASY/STANDARD/HARD/EXTREME) are part of the game system
- Examples section is valuable for few-shot learning

### Combat Narration

**Purpose:** Generate vivid combat descriptions.

**Key Sections:**
- Narration principles
- Combat vocabulary
- Output format
- Condition descriptions
- Death/defeat handling

**Variables:**
```typescript
{
  SESSION_ID: string;
  COMBAT_STATE: string;    // Current combat JSON
  LAST_ACTION: string;     // What just happened
  COMBATANTS: string;      // List of combatants
}
```

**Output Format:**
```json
{
  "action_description": "what just happened",
  "result_impact": "mechanical effect",
  "situation_update": "current state",
  "prompt": "what's next"
}
```

**Modification Guidelines:**
- Vocabulary lists can be expanded
- Keep narration concise (2-4 sentences)
- Condition descriptions should match game mechanics
- Death handling is sensitive - maintain gravity without gratuitousness

## Shared Resources

### Tone Guide

**Purpose:** Reference document for narrative voice consistency.

**Key Sections:**
- Preferred words by category
- Words to avoid
- Style rules
- Sensory balance
- Emotional register

**No Variables** - This is a reference document included in other prompts.

**Modification Guidelines:**
- Expand vocabulary lists freely
- Keep "avoid" list focused on tone-breaking words
- Style rules should be concrete and actionable
- Balance dark atmosphere with playability

## Adding New Prompts

### 1. Create the Markdown File

```bash
touch packages/prompts/src/raw/<category>/<name>.md
```

### 2. Write the Prompt

Follow the standard structure:
```markdown
# Prompt Name

Brief description.

## Context Variables
- {{VARIABLE_1}}: Description
- {{VARIABLE_2}}: Description

## Instructions
...

## Output Format
...
```

### 3. Update FILE_MAP

In `langfuse-executor.ts`:
```typescript
const FILE_MAP = {
  // ...existing prompts
  'RPG MCP New Prompt': resolve(__dirname, './raw/<category>/<name>.md'),
};
```

### 4. Update Types

In `generated/prompt-names.ts` (or let codegen handle it):
```typescript
export enum PromptName {
  // ...existing
  NewPrompt = 'RPG MCP New Prompt',
}
```

In `types.ts`:
```typescript
export interface NewPromptVariables {
  VARIABLE_1: string;
  VARIABLE_2: string;
}
```

### 5. Add Tests

In `__tests__/langfuse-executor.test.ts`:
```typescript
it('should load new prompt', async () => {
  const prompt = await getRawPrompt(PromptName.NewPrompt);
  expect(prompt).toContain('expected content');
});
```

### 6. Upload to Langfuse

Follow the steps in [Langfuse Setup](./langfuse-setup.md#uploading-prompts).

## Prompt Quality Checklist

Before deploying a prompt change:

- [ ] Variables are documented with expected types
- [ ] Output format is specified with examples
- [ ] Edge cases are addressed
- [ ] Forbidden actions are listed (if applicable)
- [ ] Tone matches tone-guide.md
- [ ] Tests pass
- [ ] Local testing shows expected behavior
- [ ] Changes are documented in commit message
