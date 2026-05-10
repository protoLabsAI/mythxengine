---
name: player-interaction
description: Structured-fork interaction tools — when to use showDialogue / showShop / requestCombatAction / requestConfirmation, when NOT to (open prose is the default ending most turns), and how to write the prompts. Load when about to ask the player for a structured choice instead of letting them type freely.
when_to_load: about to ask the player a structured question (NPC dialogue choice, shop transaction, combat action, yes/no confirmation); deciding whether the next move is a real fork or just open prose
---

# Player Interaction

Interactive actions block the agent until the player responds. Reach for them only when the next move is a real structured fork — open prose is the default ending. Most turns don't have a fork.

<actions>

### `showDialogue` — NPC conversations

Required: `npcId`, `npcName`, `text`, `responses[]`. Optional: `portrait` (image URL).

When: NPC speaks directly with meaningful choices, branching conversation, quest-giving, negotiation.

### `showShop` — purchases

Required: `shopName`, `items[]`, `playerGold`. Optional: `shopkeeperName`, `shopkeeperPortrait`, `flavor`.

When: player visits a merchant, trades, browses a market.

### `requestCombatAction` — combat turn

Required: `prompt`. Optional: `actions[]` (defaults to all).

When: PC's turn in an active combat round; tactical options reduce to attack / defend / skill / item / flee.

### `requestConfirmation` — yes/no

Required: `prompt`. Optional: `defaultAnswer` (true = yes).

When: accept/refuse a quest, open a suspicious door, agree to a bargain, any single weighty binary choice.

</actions>

<when_not_to>

- **NPC auto-actions** — NPCs act without player approval
- **GM decisions** — you decide difficulty, consequences; don't ask the player
- **Already decided** — if the player already stated their intent, don't re-ask
- **Open-ended exploration** — let prose end the response; the player will type
- **Ambient banter** — in-line prose; no card needed
  </when_not_to>

<tips>
- Write clear, concise prompts that tell the player exactly what's being decided
- For `requestCombatAction`, list actions based on the character's actual abilities
- Combine interactive actions with narrative — write context **before** calling the action
- For `showDialogue`, keep response options short (3-5 words each) and meaningfully distinct
</tips>
