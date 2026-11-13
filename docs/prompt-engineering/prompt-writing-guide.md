# Prompt Writing Guide

This guide covers best practices for writing effective prompts for LLM-powered applications.

## Fundamentals

### Structure Your Prompts

A well-structured prompt has clear sections:

```markdown
# Role/Identity
Who the model should be

## Context
What the model needs to know

## Instructions
What the model should do

## Output Format
How the model should respond

## Examples (Optional)
Demonstrations of expected behavior

## Constraints
What the model should NOT do
```

### Be Specific, Not Vague

**Bad:**
```
Help the user with their task.
```

**Good:**
```
You are a game master for a tabletop RPG. When the player declares an action:
1. Interpret what they're trying to achieve
2. Determine if it requires a dice roll
3. If yes, specify the ability and difficulty
4. Narrate the outcome in 2-4 sentences
```

### Use Consistent Formatting

Pick a formatting style and stick to it:

- **Markdown** for structured prompts
- **XML tags** for output parsing
- **JSON** for structured data

## Variable Design

### Naming Conventions

Use `SCREAMING_SNAKE_CASE` for variables:

```markdown
Session ID: {{SESSION_ID}}
Player Action: {{PLAYER_ACTION}}
Current Scene: {{CURRENT_SCENE}}
```

### Document Expected Values

In your types, document what each variable contains:

```typescript
interface GameMasterVariables {
  /** Unique session identifier, e.g., "session-abc123" */
  SESSION_ID: string;

  /** The player's declared action in natural language */
  PLAYER_ACTION: string;

  /** JSON string containing current scene state */
  CURRENT_SCENE: string;
}
```

### Handle Missing Variables

`compileTemplate` supports `{{VARIABLE}}` replacement and one kind of conditional: a `{{#if VARIABLE}}…{{/if}}` block. The block's body is kept when the variable is truthy (a non-empty string, `true`, a non-zero number) and dropped when it is missing or falsy. Conditionals resolve before variables are substituted. There is no `{{else}}` and no nesting; use sibling blocks instead, as `raw/deep-agent/tone-guidance.md` does with one `{{#if TONE_X}}` block per tone:

```markdown
{{#if TONE_GRIM}}
## Grim
Wounds linger. Victories cost something.
{{/if}}

{{#if TONE_HEROIC}}
## Heroic
Danger is real, but courage is rewarded.
{{/if}}
```

```typescript
compileTemplate(toneTemplate, { TONE_GRIM: tone === 'grim', TONE_HEROIC: tone === 'heroic' });
```

A template with no `{{#if}}` is returned unchanged by the conditional pass.

For a value that is merely optional, prefer handling it in code before calling `compileTemplate`:

```typescript
// Handle optional variables with defaults
const variables = {
  SESSION_ID: sessionId,
  PLAYER_ACTION: playerAction,
  // Provide default for optional variable
  PREVIOUS_ACTIONS: previousActions || 'No previous actions recorded.',
};

const compiled = compileTemplate(template, variables);
```

Or design prompts to work with empty values:

```markdown
## Previous Actions
{{PREVIOUS_ACTIONS}}

## Current Action
{{PLAYER_ACTION}}
```

Then pass an empty string or descriptive placeholder:
```typescript
PREVIOUS_ACTIONS: actions.length > 0
  ? actions.join('\n')
  : '(none)'
```

## Output Design

### Use Structured Output Tags

Define clear XML tags for different output types:

```markdown
## Output Format

<scratchpad>
Your reasoning process. Not shown to users.
</scratchpad>

<mechanics>
Tool calls and dice rolls.
</mechanics>

<narration>
The story text shown to players.
</narration>
```

### Make Parsing Easy

Design outputs that are easy to parse:

**Hard to Parse:**
```
The goblin attacks and deals 5 damage. Roll initiative!
```

**Easy to Parse:**
```xml
<action_result>
{
  "type": "attack",
  "attacker": "goblin",
  "damage": 5,
  "next_step": "roll_initiative"
}
</action_result>

<narration>
The goblin's rusty blade catches your arm. Blood wells from the wound.
</narration>
```

### Specify JSON Schema When Needed

For complex outputs, include the expected schema:

```markdown
## Output Format

Respond with JSON in this exact structure:

```json
{
  "action_type": "test_required | auto_success | auto_fail",
  "ability": "STR | AGI | WIT | CON",
  "difficulty": 8 | 12 | 16 | 20,
  "reasoning": "string explaining your decision"
}
```
```

## Tone and Style

### Define Voice Clearly

```markdown
## Tone Guidelines

Write in:
- Present tense, active voice
- Second person for player-directed narration
- Concise sentences (2-4 per description)

Use words like: shadow, rust, decay, blade, bone
Avoid words like: nice, awesome, amazing, beautiful
```

### Provide Examples

Show don't tell:

```markdown
## Examples

**Bad (too pleasant):**
"You enter a lovely tavern with a cheerful innkeeper."

**Good (atmospheric):**
"Smoke coils from the tavern's chimney. Inside, a one-eyed woman
watches you enter, her scarred hand resting on a cleaver."
```

### Include Anti-Examples

Show what NOT to do:

```markdown
## Forbidden Patterns

NEVER:
- Use modern slang ("totally epic", "super cool")
- Break the fourth wall
- Reference real-world events
- Use exclamation marks excessively!!!
```

## Context Management

### Prioritize Information

Put the most important context first:

```markdown
## Current Situation (CRITICAL)
{{IMMEDIATE_CONTEXT}}

## Background (Reference)
{{WORLD_STATE}}

## History (If Needed)
{{PREVIOUS_EVENTS}}
```

### Summarize Long Context

For lengthy game states, provide summaries:

```markdown
## Game State Summary
- Location: Ruined Temple, East Wing
- Party: 3 members, 2 wounded
- Threats: 2 goblins, 1 ogre (distant)
- Resources: Low on torches, 1 healing potion

## Full State (for reference)
{{FULL_GAME_STATE_JSON}}
```

### Use Chunking for Lists

Break long lists into categories:

```markdown
## Available Actions

### Movement
- Move to adjacent room
- Climb/Jump obstacles
- Sneak past enemies

### Combat
- Attack with equipped weapon
- Use special ability
- Defend/Dodge

### Interaction
- Examine objects
- Talk to NPCs
- Use items
```

## Instruction Design

### Use Numbered Steps

For complex procedures:

```markdown
## Resolution Process

1. **Parse Intent**: What is the player trying to achieve?
2. **Check Feasibility**: Is this possible in the current situation?
3. **Determine Method**: How should this be resolved?
   - Auto-success for trivial actions
   - Auto-fail for impossible actions
   - Dice roll for uncertain outcomes
4. **Execute**: Perform the resolution
5. **Narrate**: Describe what happens
```

### Include Decision Trees

For branching logic:

```markdown
## Combat Resolution

IF attacker roll >= defender defense:
  → HIT: Calculate damage, apply to defender
  → IF defender HP <= 0:
    → DEFEATED: Remove from combat
ELSE:
  → MISS: No damage, describe the miss
```

### Specify Edge Cases

Address unusual situations:

```markdown
## Edge Cases

- **Tied rolls**: Attacker wins ties
- **Zero HP**: Character is incapacitated, not dead
- **Missing information**: Ask for clarification, don't assume
- **Impossible actions**: Explain why, suggest alternatives
```

## Testing Prompts

### Test with Diverse Inputs

Create test cases for:
- Happy path (normal usage)
- Edge cases (unusual inputs)
- Error cases (invalid inputs)
- Boundary cases (limits)

### Check for Consistency

Run the same prompt multiple times:
- Does it produce consistent formatting?
- Are decisions reproducible?
- Does tone remain stable?

### Measure Quality Metrics

Track:
- Parse success rate
- User satisfaction scores
- Task completion rate
- Token efficiency

## Common Pitfalls

### 1. Over-Specification

**Problem:** Prompt is so detailed it becomes brittle.

**Solution:** Specify principles, not every case.

```markdown
# Bad: Listing every possible action
If player says "attack", roll d20...
If player says "hit", roll d20...
If player says "strike", roll d20...

# Good: Specify the principle
For any aggressive action toward an enemy, resolve as a combat attack.
```

### 2. Under-Specification

**Problem:** Prompt is too vague, outputs are inconsistent.

**Solution:** Add concrete examples and constraints.

### 3. Context Overload

**Problem:** Too much context, model loses focus.

**Solution:** Summarize, prioritize, and chunk information.

### 4. Inconsistent Formatting

**Problem:** Output format varies between calls.

**Solution:** Provide exact format templates with examples.

### 5. Missing Error Handling

**Problem:** Model doesn't know what to do with bad input.

**Solution:** Include explicit error handling instructions.

```markdown
## Error Handling

If you cannot understand the player's intent:
1. State what you understood
2. Ask a clarifying question
3. Suggest possible interpretations
```

## Prompt Maintenance

### Version Your Prompts

Track changes over time:
- Use Langfuse versioning
- Keep local markdown in git
- Document breaking changes

### Review Regularly

Schedule periodic reviews:
- Are outputs still high quality?
- Has the model behavior changed?
- Are there new edge cases?

### Collect Feedback

Gather data on prompt performance:
- User ratings
- Error logs
- Completion rates
- Token usage trends
