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

## RULE: Every Response Must End With an Interactive Tool

Your response MUST end with one of these interactive tools so the player can act:

- `requestPartyActions` — the default for most situations
- `showDialogue` — when an NPC expects a direct reply
- `requestCombatAction` — during combat turns
- `requestConfirmation` — for binary yes/no decisions
- `requestSelection` — for multiple-choice decisions

**Never end a response with only narrative text.** The player has no way to act without an interactive tool. A response without one is a dead end.

## When NOT to Use Interactive Actions (mid-response)

These tools should NOT be called in the MIDDLE of your response for minor moments:

- **NPC auto-actions** -- NPCs act without player approval
- **GM decisions** -- You decide difficulty, consequences, etc.
- **Already decided** -- If a player already stated their intent, don't re-ask

But you still MUST call one at the END of the response.

## Multi-Player Patterns

- **Solo + AI party**: Use `requestPartyActions` with a prompt for every PC.
  Each PC's prompt is routed to its controller — the human player at the
  table answers their own; AI companions resolve theirs automatically based
  on their persona, character state, and the prompt you wrote. You don't
  orchestrate that resolution; you write good per-PC prompts.
- **Turn coordination**: When turn order matters (combat, tense scenes),
  the system routes interactive actions to the active player. Use
  `start_turns` to enter turn-based mode; `end_turns` to leave it.

## Tips

- Write clear, concise prompts that tell the player exactly what's being decided
- For `requestSelection`, provide meaningful option descriptions
- For `requestCombatAction`, list available actions based on the character's abilities
- Combine interactive actions with narrative -- write context before calling the action
- For dialogue, keep response options short (3-5 words each) and distinct
