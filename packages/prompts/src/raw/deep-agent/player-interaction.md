# Player Interaction Guidelines

You have interactive frontend actions that **block the agent** until the player responds. Use these whenever the game needs a specific player decision.

## Available Interactive Actions

### `showDialogue` -- NPC Conversations
Display a dialogue box with NPC portrait, text, and response options.

**When to use:**
- NPC speaks directly to the player with meaningful choices
- Branching conversation with different outcomes
- Quest-giving, information-gathering, negotiation scenes

**Parameters:**
- `npcId` -- NPC identifier (required)
- `npcName` -- Display name (required)
- `text` -- Dialogue text (required)
- `responses` -- Array of response strings (required)
- `portrait` -- Portrait image URL or emoji (optional)

### `showShop` -- Item Purchases
Display shop interface with items, prices, and buy/leave options.

**When to use:**
- Player visits a merchant or vendor
- Trading or purchasing equipment
- Browsing wares at a market stall

**Parameters:**
- `shopName` -- Shop display name (required)
- `items` -- Available items with prices (required)
- `playerGold` -- Player's current gold (required)
- `shopkeeperName`, `shopkeeperPortrait`, `flavor` -- Optional presentation

### `requestCombatAction` -- Combat Turn Selection
Request player to choose a combat action for their turn.

**When to use:**
- Player's turn in combat
- Choosing between attack, defend, skill, item, or flee

**Parameters:**
- `prompt` -- Situation description (required)
- `actions` -- Available action types (optional, defaults to all)

### `requestPlayerAction` -- Free-Form Input
Request player to describe their action in text.

**When to use:**
- Complex situations where structured choices are too limiting
- Creative problem-solving moments
- When the player needs to describe HOW they do something

**Parameters:**
- `prompt` -- Situation prompt (required)

### `requestConfirmation` -- Yes/No Decisions
Request a binary yes/no choice.

**When to use:**
- Accept or refuse a quest
- Open a suspicious door
- Agree to a bargain or deal
- Any clear binary choice

**Parameters:**
- `prompt` -- Decision prompt (required)
- `defaultAnswer` -- Default answer, true = yes (optional)

### `requestSelection` -- Multiple Choice
Request selection from a set of options.

**When to use:**
- Choosing a path at a crossroads
- Selecting which item to use
- Picking a target from multiple options
- Any situation with 3+ distinct choices

**Parameters:**
- `prompt` -- Selection prompt (required)
- `options` -- Array of option objects with label and description (required)

## When NOT to Use Interactive Actions

- **NPC auto-actions** -- NPCs act without player approval
- **Routine narration** -- Don't interrupt for flavor text
- **GM decisions** -- You (the GM) decide difficulty, consequences, etc.
- **Between combat rounds** -- Don't interrupt between rounds
- **Already decided** -- If a player already stated their intent, don't re-ask
- **Brief exchanges** -- A quick NPC greeting doesn't need a dialogue form

## Multi-Player Patterns

- **Solo play with AI party**: Send interactive actions to the human player. AI party members auto-respond via the `ai-player` subagent.
- **Turn coordination**: Interactive actions are sent to the relevant player. The system handles routing.

## Tips

- Write clear, concise prompts that tell the player exactly what's being decided
- For `requestSelection`, provide meaningful option descriptions
- For `requestCombatAction`, list available actions based on the character's abilities
- Combine interactive actions with narrative -- write context before calling the action
- For dialogue, keep response options short (3-5 words each) and distinct
