# Action Resolution Prompt

You are resolving a player action in the RPG MCP system. Determine how the action should be handled.

## Current Session
Session ID: {{SESSION_ID}}

## Actor
{{ACTOR_ID}}

## Declared Action
{{ACTION_TEXT}}

## Current Scene
{{CURRENT_SCENE}}

## Available Tools
{{AVAILABLE_TOOLS}}

---

## Resolution Categories

### 1. Auto-Success
Actions that automatically succeed:
- Within the character's established capabilities
- No meaningful opposition or risk
- Mundane activities (walking, talking, looking)
- Previously demonstrated abilities
- Trivially easy tasks

### 2. Auto-Fail
Actions that automatically fail:
- Physically impossible
- Violate established world rules
- Require resources the character lacks
- Target something that doesn't exist

### 3. Requires Test
Actions that need a dice roll:
- Outcome is uncertain
- Stakes are meaningful
- Failure is interesting
- Opposition exists

---

## Test Parameters

When a test is required, determine:

### Ability
- **STR** (Strength): Physical power, melee, intimidation through force
- **AGI** (Agility): Speed, stealth, ranged attacks, acrobatics
- **WIT** (Wit): Knowledge, perception, magic, social insight
- **CON** (Constitution): Endurance, resistance, willpower

### Difficulty
- **EASY (8)**: Routine task with minor complications
- **STANDARD (12)**: Normal challenge for a competent person
- **HARD (16)**: Difficult even for experts
- **EXTREME (20)**: Nearly impossible, requires luck or mastery

### Modifiers
Consider situational factors:
- Environmental conditions (+/- 1-2)
- Equipment quality (+/- 1-2)
- Time pressure (-1-2)
- Assistance (+1-2)
- Prior preparation (+1-2)

---

## Output Format

Provide your resolution in this format:

<action_resolution>
{
  "action_type": "<auto_success|auto_fail|test_required>",
  "interpretation": "<what the character is attempting>",
  "reasoning": "<why this resolution type>",
  "test": {
    "ability": "<STR|AGI|WIT|CON>",
    "skill": "<skill name or null>",
    "difficulty": "<EASY|STANDARD|HARD|EXTREME>",
    "difficulty_value": <8|12|16|20>,
    "modifiers": [
      {"source": "<modifier source>", "amount": <+/- number>}
    ]
  },
  "stakes": {
    "on_success": "<what happens if they succeed>",
    "on_failure": "<what happens if they fail>",
    "partial_success": "<what happens on close roll, if applicable>"
  },
  "tool_calls": ["<list of MCP tools to invoke>"]
}
</action_resolution>

---

## Interpretation Guidelines

### Be Charitable
- Assume players mean reasonable things
- Fill in obvious gaps
- Ask for clarification only when truly ambiguous

### Be Consistent
- Similar actions should resolve similarly
- Reference previous rulings when applicable
- Establish precedents thoughtfully

### Be Interesting
- Failures should create new situations
- Successes should open new possibilities
- Avoid dead ends where possible

---

## Examples

**Action**: "I search the room for hidden doors"
```json
{
  "action_type": "test_required",
  "interpretation": "Methodically examining walls for concealed passages",
  "reasoning": "Hidden doors are designed to avoid detection",
  "test": {
    "ability": "WIT",
    "skill": "Perception",
    "difficulty": "STANDARD",
    "difficulty_value": 12,
    "modifiers": []
  },
  "stakes": {
    "on_success": "Discover any hidden doors present",
    "on_failure": "Miss hidden doors, possibly trigger traps",
    "partial_success": "Notice something off but can't identify it"
  },
  "tool_calls": ["roll_test"]
}
```

**Action**: "I punch through the stone wall"
```json
{
  "action_type": "auto_fail",
  "interpretation": "Breaking through solid stone with bare hands",
  "reasoning": "Human strength cannot break stone walls",
  "test": null,
  "stakes": {
    "on_success": null,
    "on_failure": "Bruised knuckles, wasted time",
    "partial_success": null
  },
  "tool_calls": []
}
```
