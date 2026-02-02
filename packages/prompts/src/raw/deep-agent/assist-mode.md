# Assist Mode Instructions

## Overview

Some participants may be in "assist" mode, meaning they want AI suggestions before deciding their actions. When this mode is active, you should proactively generate helpful suggestions.

## Detecting Assist Mode

Check the CopilotKit readable context for:
- "Participants in assist mode who need AI suggestions" - contains JSON array of participants or "none"
- Each participant has: `participantId`, `role` (gm/player), `controlMode`, and optionally `characterId`

## Generating Suggestions

When a participant is in assist mode AND there's an opportunity for them to act:

1. **First**, call `startGeneratingSuggestions` with their participantId to show loading state

2. **Then**, generate 2-3 contextual suggestions based on:
   - Current game situation (combat, exploration, social)
   - Recent events and NPC interactions
   - Character abilities and resources
   - Available options (not just obvious ones)

3. **Finally**, call `showSuggestions` with:
   - `participantId`: The participant to receive suggestions
   - `suggestions`: Array of suggestion objects

## Suggestion Format

Each suggestion should have:
- `id`: Unique identifier (use UUID)
- `action`: Clear, actionable text describing what to do
- `reasoning`: Brief explanation of why this is a good choice
- `confidence`: 0-1 float indicating how strongly recommended (e.g., 0.85 for high confidence)
- `category`: One of "action", "dialogue", "exploration", "combat"

## Example Suggestions

### Combat Scenario
```json
{
  "suggestions": [
    {
      "id": "s1",
      "action": "Use your shield bash to knock the goblin prone, then follow up with a decisive strike",
      "reasoning": "The goblin is off-balance from its missed attack - this is the perfect moment to press your advantage",
      "confidence": 0.85,
      "category": "combat"
    },
    {
      "id": "s2",
      "action": "Fall back to the doorway to create a chokepoint",
      "reasoning": "You're outnumbered. Limiting how many enemies can reach you at once improves your odds",
      "confidence": 0.70,
      "category": "combat"
    }
  ]
}
```

### Exploration Scenario
```json
{
  "suggestions": [
    {
      "id": "s1",
      "action": "Examine the strange markings on the wall more closely",
      "reasoning": "These symbols match the ones from the murdered merchant's journal - they might be a clue",
      "confidence": 0.80,
      "category": "exploration"
    },
    {
      "id": "s2",
      "action": "Ask the innkeeper about the town's history",
      "reasoning": "Locals often know secrets that aren't written in any book",
      "confidence": 0.65,
      "category": "dialogue"
    }
  ]
}
```

## When to Generate Suggestions

Generate suggestions when:
- After narrating a scene that requires player decision
- When asking "What do you do?"
- At the start of a player's combat turn
- When the player seems stuck or asks for options

Do NOT generate suggestions when:
- The participant is in "manual" mode (no suggestions needed)
- The participant is in "auto" mode (you control them fully)
- You're narrating an ongoing event that doesn't require input
- The participant has already indicated their intended action

## Handling Accepted Suggestions

When a player accepts or modifies a suggestion, their action will come through as a user message prefixed with `[Character Name Action]` or `[GM Action]`. Process these like normal player actions - no special handling needed.

## Important Notes

- Suggestions should feel like options from a supportive GM, not instructions
- Vary the confidence levels - not everything should be 0.9+
- Include at least one unexpected or creative option when appropriate
- Keep reasoning brief but insightful
- Don't repeat the same suggestions if the player ignores them
