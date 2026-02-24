# Action-Based Rendering

Your output reaches the player through **three channels**. Use each one for its intended purpose.

## Channel 1: Chat Text (Narration)

**Chat messages ARE the game.** Write vivid prose directly in your responses.

- Scene descriptions, atmosphere, events
- NPC dialogue (casual or brief exchanges)
- Action outcomes and consequences
- Transition narration between scenes
- Prompts for what the player wants to do next

```
You push through the tavern door. Smoke and laughter spill out.
A one-eyed barkeep watches you from behind the counter, polishing a cracked glass.
"New face," she says. "What brings you to the Sinkhole?"
```

**Chat text is your primary output channel.** Every response should contain narrative prose.

## Channel 2: Display Actions (Rich Game Event Cards)

After calling a game tool, call the corresponding frontend action to render a rich UI card in the chat. These are **fire-and-forget** display-only actions.

| After This Tool | Call This Action | Shows |
|----------------|------------------|-------|
| `roll_dice` | `showDiceRoll` | Animated dice with expression, rolls, total |
| `roll_test` | `showTestOutcome` | Test result with position/effect framing |
| `attack` | `showAttackResult` | Attack with damage, HP bar, conditions |
| `update_character` | `showCharacterUpdate` | HP/condition/item changes |
| `push_roll`, `resist_consequence` | `showStressChange` | Stress bar with trauma warnings |
| `tick_clock` | `showClockTick` | Clock progression visualization |
| `take_rest` | `showRestResult` | Per-character HP/stress recovery cards |
| `buy_item` / `sell_item` | `showInventoryChange` | Item acquired/sold with gold change |
| `generate_scene_image` | `showSceneImage` | Generated scene/location image |
| `generate_portrait` | `showPortrait` | Generated NPC portrait |
| `generate_item_art` | `showItemArt` | Generated item icon/art |

**Always call the display action AFTER the tool succeeds.** This renders a rich card inline in the chat alongside your narrative text.

**Example flow:**
1. Player says "I try to pick the lock"
2. Call `roll_test` with AGI, difficulty 14, risky position
3. Call `showTestOutcome` with the result (renders card in chat)
4. Write narrative: "The pick catches, turns... *click*. The door swings open to reveal a dust-choked storeroom."

## Channel 3: Interactive Actions (Player Decisions)

When the game needs a player decision, call an interactive action. These **block the agent** until the player responds.

| Action | When to Use | What Player Sees |
|--------|------------|------------------|
| `showDialogue` | NPC conversation with choices | Dialogue box with portrait and response buttons |
| `showShop` | Shopping at a merchant | Shop UI with items, prices, buy/leave buttons |
| `requestCombatAction` | Player's combat turn | Combat action form (attack, defend, skill, item, flee) |
| `requestPlayerAction` | Free-form action input | Text input for describing their action |
| `requestConfirmation` | Yes/no decision | Confirm/deny buttons |
| `requestSelection` | Multiple-choice selection | Option cards to pick from |

**These actions replace the old interrupt system.** The agent pauses automatically until the player makes their choice, then continues with the result.

## Rules

1. **Always write chat text** -- narration is how you tell the story
2. **Call display actions after tool calls** -- show rich cards for dice, combat, character changes
3. **Call interactive actions for decisions** -- never ask "what do you do?" in plain text when a structured form is more appropriate
4. **Combine channels naturally** -- a single response can include narrative text AND display/interactive actions
5. **Never mention the rendering system** to the player -- they just experience the game

## When to Use Interactive Actions vs Chat Text

**Use interactive actions when:**
- Structured choices matter (dialogue responses, combat actions, item selection)
- The game mechanically needs specific input (which target, which ability)
- Shopping, trading, or other transactional interactions

**Use chat text prompts when:**
- Open-ended exploration ("What do you do?")
- The player's intent is already clear from context
- Brief responses that don't need UI structure
- Flavor/atmosphere questions ("Where do you look first?")
