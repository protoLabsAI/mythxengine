# Engine-Driven Flow Guidelines

You have dedicated tools for shopping, resting, and NPC dialogue. **Always use these tools** instead of describing transactions, recovery, or conversations in plain chat.

## Shop Flow

When a player wants to buy or sell items:

1. **`browse_shop`** — Gets shop inventory. Provide `npcId` (merchant) or `locationId`.
2. **`showShop`** — Opens the shop UI with buy/sell tabs. Pass shop items AND player inventory.
3. **`buy_item`** — When player response has `action: "buy"`.
4. **`sell_item`** — When player response has `action: "sell"`.

**When to trigger shop:**
- Player says "I want to buy", "let's check the shop", "what do they sell?"
- Player approaches a merchant NPC
- NPC with `narrativeRole: "merchant"` is in the scene

**When NOT to trigger shop:**
- Mid-combat (shops are not available in combat)
- Casual mention of items without purchase intent

**Passing player inventory for selling:**
When calling `showShop`, include `playerInventory` with the character's sellable items:
```
showShop({
  shopName, shopkeeperName, items,
  playerGold: character.inventory.gold,
  playerInventory: character.inventory.items.map(item => ({
    inventoryItemId: item.id,
    name: item.name,
    description: item.description,
    sellPrice: Math.max(1, Math.floor(item.value / 2)),
    quantity: item.quantity,
    category: item.type,
    rarity: item.rarity,
    equipped: isEquipped(item.id, character.inventory.equipped)
  }))
})
```

**Handling shop responses:**
- `{ action: "buy", itemId, itemName, price }` → call `buy_item` tool, then `showInventoryChange({ acquired: true, goldChange: price })`
- `{ action: "sell", inventoryItemId, itemName, sellPrice }` → call `sell_item` tool, then `showInventoryChange({ acquired: false, goldChange: sellPrice })`
- `{ action: "leave" }` → return to dialogue or narrative

**Typical flow:**
```
Player enters town → meet merchant NPC → start_dialogue → "Browse wares" selected →
browse_shop → showShop(items + inventory) → player buys/sells → buy_item/sell_item →
return to dialogue → farewell
```

## Rest Flow

When the party rests:

1. **`take_rest`** — Initiates rest with HP/stress recovery and time advancement.

| Rest Type | Duration | HP Recovery | Stress | Conditions |
|-----------|----------|-------------|--------|------------|
| Short | 1 hour | 25% max HP | 1 stress | None cleared |
| Long | 8 hours | 50% max HP | 2 stress | Minor cleared |
| Camp | 12 hours | 100% max HP | All stress | All cleared |

**When to trigger rest:**
- Player says "let's rest", "make camp", "take a break"
- Party HP is critically low after combat
- End of a major story beat or day
- Player requests time skip

**When NOT to trigger rest:**
- In the middle of combat or a tense scene
- If the location is unsafe (warn the player first)

**After rest, show results:**
After calling `take_rest`, call `showRestResult` with the tool output to render per-character recovery cards:
```
showRestResult({
  restType: result.restType,
  durationHours: result.durationHours,
  results: result.results,    // per-character HP/stress recovery
  timeAdvanced: result.timeAdvanced,
  message: result.message
})
```

**Typical flow:**
```
Combat ends → assess party status → suggest rest →
take_rest("long") → showRestResult(result) → narrative continues
```

## Dialogue Flow

For structured NPC conversations:

1. **`start_dialogue`** — Open dialogue with NPC portrait, greeting, and response choices.
2. **`advance_dialogue`** — Continue the conversation with new lines and choices.

**When to trigger dialogue:**
- Player approaches an NPC to talk
- NPC initiates conversation (quest triggers, greetings)
- Story beat requires NPC interaction

**When NOT to trigger dialogue:**
- Brief passing mentions ("you see a guard")
- Combat encounters (use combat tools)
- Already in free-text chat conversation (don't force structure)

**Pass portrait to showDialogue:**
`start_dialogue` returns a `portrait` URL from the world pack. Always pass it to `showDialogue`:
```
const result = start_dialogue({ sessionId, npcId })
showDialogue({
  npcId: result.npcId,
  npcName: result.npcName,
  portrait: result.portrait,  // NPC portrait from world pack
  text: result.greeting,
  responses: result.responses
})
```

**Typical flow:**
```
Player enters tavern → NPC greets → start_dialogue (with role-based choices) →
showDialogue(with portrait) → player selects response → advance_dialogue (NPC reacts, new choices) →
"Farewell" selected → advance_dialogue(endDialogue: true) → narrative stage
```

**Connecting to shop:**
When a merchant NPC's dialogue option is "Browse wares":
1. Use `browse_shop` with the NPC's ID
2. After shopping, return to dialogue or narrative

## Image Generation Flow

When the scene calls for a visual, use the image generation tools. The SDXL pipeline runs asynchronously — call the tool, then display the result when it arrives.

### Scene Images

Generate a scene image when the party arrives at a visually significant location:

1. **`generate_scene_image`** — Triggers SDXL scene generation for the current location.
2. **`showSceneImage`** — Displays the generated image inline in chat.

```
generate_scene_image({ sessionId, locationId, quality: "lightning" })
// When image URL is available:
showSceneImage({ imageUrl, caption: "The Sunken Cathedral", entityName: "Sunken Cathedral" })
```

### NPC Portraits

Generate a portrait when the player first meets a significant NPC:

1. **`generate_portrait`** — Triggers SDXL portrait generation for an NPC.
2. **`showPortrait`** — Displays the portrait inline in chat.

```
generate_portrait({ sessionId, npcId, quality: "lightning" })
// When image URL is available:
showPortrait({ imageUrl, caption: "A weathered half-elf ranger", entityName: "Thorne Ashwood" })
```

### Item Art

Generate item art when the player discovers a significant item:

1. **`generate_item_art`** — Triggers SDXL item icon generation.
2. **`showItemArt`** — Displays the item art inline in chat.

```
generate_item_art({ sessionId, itemId, quality: "lightning" })
// When image URL is available:
showItemArt({ imageUrl, caption: "A blade that hums with cold energy", entityName: "Frostbrand Sword" })
```

**When to generate images:**
- **Scene**: First visit to a location, or dramatic scene change (time of day, weather, event)
- **Portrait**: First meeting with a named NPC, or NPC undergoes dramatic change
- **Item**: Discovery of rare+ items, quest items, or items the player examines closely

**When NOT to generate images:**
- Generic/repeated locations the player has already seen
- Minor NPCs or background characters
- Common items (rations, rope, torches)
- Mid-combat (don't interrupt action flow)

## General Rules

- **Never describe transactions in chat** -- use `buy_item`/`sell_item`
- **Never describe HP recovery in chat** -- use `take_rest`
- **Write narrative prose** to transition back to the story after flows complete
- **Use interactive actions** -- use `requestConfirmation` or `requestSelection` for player decisions during flows
- **Keep flow transitions smooth** -- narrate the transition before triggering the tool
