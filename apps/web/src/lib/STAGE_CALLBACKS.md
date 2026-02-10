# Stage Callback Messages

When players interact with stage components (dialogue, shop, rest), the frontend sends structured messages to the agent. These messages follow the pattern `[STAGE:ACTION]` with optional JSON data.

## Message Format

All stage callback messages are sent as player actions:

```
[STAGE:ACTION_TYPE] Optional JSON data
```

The agent receives these in the same message stream as player text commands, processed as `[PLAYER:ACTION] {content}`.

## Stage Callback Types

### Dialogue Response

**Message:** `[STAGE:DIALOGUE] response_text`

Triggered when player selects a dialogue option.

**Example:**
```
[STAGE:DIALOGUE] Tell me more about the prophecy
```

**Agent should:**
- Treat as player spoken dialogue
- Continue conversation in dialogue stage
- Emit next dialogue or narrative stage based on response

### Shop Interaction

#### Buy Item

**Message:** `[STAGE:SHOP_BUY] {"itemId":"sword_01","name":"Iron Sword","price":50}`

Triggered when player clicks buy on a shop item.

**Example:**
```
[STAGE:SHOP_BUY] {"itemId":"sword_01","name":"Iron Sword","price":50}
```

**Agent should:**
- Deduct gold from player
- Add item to inventory
- Update shop stage with new player gold
- Emit narrative stage with transaction confirmation
- Stay in shop stage or transition based on game state

#### Leave Shop

**Message:** `[STAGE:SHOP_LEAVE]`

Triggered when player clicks leave/exit button.

**Example:**
```
[STAGE:SHOP_LEAVE]
```

**Agent should:**
- Exit shop immediately
- Emit previous scene stage (typically narrative or welcome)
- Continue game flow from before shop entered

### Rest Continuation

**Message:** `[STAGE:REST_CONTINUE]`

Triggered when player clicks continue from rest stage.

**Example:**
```
[STAGE:REST_CONTINUE]
```

**Agent should:**
- Mark rest as complete (update party status)
- Emit next scene stage (narrative, dialogue, combat, etc.)
- Continue story flow after rest

### Combat Action

**Message:** `[STAGE:COMBAT] {action}` or via CommandBar as `[PLAYER:ACTION] {action}`

Combat commands: `attack`, `defend`, `skill`, `item`, `flee`

**Example:**
```
[PLAYER:ACTION] attack
```

**Agent should:**
- Process combat action
- Update combat state
- Emit combat stage with turn progression
- Handle turn switching and enemy responses

## Processing in Agent

In your agent prompts, handle these messages similarly to regular player actions:

```
if message.content.startsWith("[STAGE:"):
  # Extract the stage action type and data
  # Route to appropriate handler
  # Emit corresponding stage changes
```

## Recommended Prompt Enhancement

Add to agent prompts:

> Stage callback messages (e.g., `[STAGE:SHOP_BUY]`, `[STAGE:DIALOGUE]`) are player interactions through the visual stage interface. Process them as direct actions:
> - Dialogue responses: Continue conversation with set_stage("dialogue")
> - Shop buy/leave: Update game state and transition stages
> - Rest continue: Mark completion and move to next scene
> - Combat commands: Process turn resolution

## Integration with Output Post-Processor

After stage callbacks are processed:
- Agent narrative explaining the action is suppressed (by output post-processor)
- The stage UI displays the results
- Only meaningful dialogue/GM responses appear in OOC chat

This ensures clean gameplay where actions are resolved through the stage UI without duplication in chat.
