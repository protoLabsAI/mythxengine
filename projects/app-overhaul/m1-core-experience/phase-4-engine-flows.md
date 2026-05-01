# M1 Phase 4: Engine-Driven Flows

**Duration**: 2 weeks
**Owner**: Full-Stack Lead
**Dependencies**: Phase 1 (Agent Stage Control), Phase 2 (Interrupts)
**Parallel Work**: Phase 5, 6 can run simultaneously

---

## Overview

Build dedicated UI stages and agent tools for the three core RPG activities that currently rely on chat: shopping, resting, and structured NPC dialogue. These flows use the stage system (Phase 1) and interrupt patterns (Phase 2) to deliver rich, interactive experiences without free-text chat.

---

## What Already Exists

| Component                | Location                                          | Status         |
| ------------------------ | ------------------------------------------------- | -------------- |
| Stage system + set_stage | Phase 1 deliverables                              | Done (Phase 1) |
| Interrupt system         | Phase 2 deliverables                              | Done (Phase 2) |
| DialogueStage            | `apps/web/src/components/stage/DialogueStage.tsx` | Done           |
| DialogueContent type     | `apps/web/src/components/stage/types.ts`          | Done           |
| Inventory tools (9)      | `packages/tools/src/inventory/`                   | Done           |
| Gold management          | `packages/tools/src/inventory/modify-gold.ts`     | Done           |
| Stress recovery tool     | `packages/tools/src/stress/recover-stress.ts`     | Done           |
| GamePhase.REST           | `packages/types/src/game/state.ts`                | Done           |
| GamePhase.DIALOGUE       | `packages/types/src/game/state.ts`                | Done           |
| World pack NPCs          | `packages/worlds/src/schema/world.ts`             | Done           |
| World pack items         | `packages/worlds/src/schema/world.ts`             | Done           |
| World pack locations     | `packages/worlds/src/schema/world.ts`             | Done           |

---

## Sub-Phases

### Sub-Phase 1: ShopStage Component + Tools (4 days)

**Goal**: Dedicated shop UI with browse, buy, sell via interrupts

**Tasks**:

- [ ] Add `"shop"` to StageType union in `apps/web/src/components/stage/types.ts`
  ```typescript
  export type StageType =
    | "welcome"
    | "narrative"
    | "dialogue"
    | "media"
    | "combat"
    | "roll"
    | "shop";
  ```
- [ ] Define `ShopContent` interface:

  ```typescript
  export interface ShopContent {
    shopId: string;
    shopName: string;
    shopkeeperName?: string;
    shopkeeperPortrait?: string;
    items: ShopItem[];
    playerGold: number;
    flavor?: string; // "A dusty shop filled with curiosities..."
  }

  interface ShopItem {
    itemId: string;
    name: string;
    description: string;
    price: number;
    quantity?: number; // -1 for unlimited
    category: string;
    rarity?: string;
  }
  ```

- [ ] Create `apps/web/src/components/stage/ShopStage.tsx`
  - Split-panel layout: items list (left) + item detail (right)
  - Buy button → CONFIRMATION interrupt → `add_item` + `modify_gold`
  - Sell tab → player inventory items with sell prices
  - Gold display at top
  - Shopkeeper portrait + flavor text
  - "Leave Shop" button → return to previous stage
- [ ] Create `packages/tools/src/shop/browse-shop.ts`
  - Accept: `sessionId`, `locationId` or `npcId`
  - Look up shop inventory from world pack location or NPC
  - Return items with prices
  - Call `set_stage("shop", shopContent)`
- [ ] Create `packages/tools/src/shop/buy-item.ts`
  - Accept: `sessionId`, `characterId`, `itemId`, `quantity`
  - Validate gold, check stock
  - Call `modify_gold` (subtract) + `add_item`
  - Emit ITEM_PURCHASED event
- [ ] Create `packages/tools/src/shop/sell-item.ts`
  - Accept: `sessionId`, `characterId`, `itemId`, `quantity`
  - Calculate sell price (typically 50% of buy price)
  - Call `remove_item` + `modify_gold` (add)
  - Emit ITEM_SOLD event
- [ ] Register in MainStage switcher

**Files**:

- `apps/web/src/components/stage/types.ts` (extend)
- `apps/web/src/components/stage/ShopStage.tsx` (new)
- `apps/web/src/components/stage/MainStage.tsx` (extend)
- `packages/tools/src/shop/browse-shop.ts` (new)
- `packages/tools/src/shop/buy-item.ts` (new)
- `packages/tools/src/shop/sell-item.ts` (new)
- `packages/tools/src/index.ts` (extend)
- `packages/tools/src/events/channels.ts` (extend: ITEM_PURCHASED, ITEM_SOLD)

**Verification**:

```bash
pnpm --filter @mythxengine/tools build
pnpm build
```

---

### Sub-Phase 2: RestStage Component + Tools (3 days)

**Goal**: Dedicated rest UI with HP/stress recovery and time advancement

**Tasks**:

- [ ] Add `"rest"` to StageType union
- [ ] Define `RestContent` interface:

  ```typescript
  export interface RestContent {
    restType: "short" | "long" | "camp";
    location?: string;
    durationHours: number;
    partyStatus: Array<{
      characterId: string;
      characterName: string;
      hpBefore: { current: number; max: number };
      stressBefore?: { current: number; max: number };
    }>;
    flavor?: string; // "The campfire crackles as night falls..."
  }

  export interface RestResult {
    characterId: string;
    hpRecovered: number;
    stressRecovered: number;
    conditionsCleared: string[];
  }
  ```

- [ ] Create `apps/web/src/components/stage/RestStage.tsx`
  - Display party status with HP/stress bars
  - Animated recovery (bars filling up)
  - Time advance display ("6 hours pass...")
  - Random encounter chance notification (if applicable)
  - "Wake Up" / "Continue" button → return to narrative
- [ ] Create `packages/tools/src/rest/take-rest.ts`
  - Accept: `sessionId`, `restType`
  - Calculate recovery amounts:
    - Short rest: 25% HP, 1 stress
    - Long rest: 50% HP, 2 stress, clear minor conditions
    - Camp rest: 100% HP, all stress (if safe location), clear all conditions
  - Call `recover-stress` for each party member
  - Advance game time (1h short, 8h long, 12h camp)
  - Check for deadline expirations during rest
  - Set stage to "rest" with recovery results
  - After recovery animation → set stage to "narrative"
- [ ] Add PARTY_RESTED event type

**Files**:

- `apps/web/src/components/stage/types.ts` (extend)
- `apps/web/src/components/stage/RestStage.tsx` (new)
- `apps/web/src/components/stage/MainStage.tsx` (extend)
- `packages/tools/src/rest/take-rest.ts` (new)
- `packages/tools/src/index.ts` (extend)
- `packages/tools/src/events/channels.ts` (extend: PARTY_RESTED)

**Verification**:

```bash
pnpm --filter @mythxengine/tools test
pnpm build
```

---

### Sub-Phase 3: Enhanced NPC Dialogue (3 days)

**Goal**: Rich NPC dialogue from world pack data with branching responses

**Tasks**:

- [ ] Create `packages/tools/src/dialogue/start-dialogue.ts`
  - Accept: `sessionId`, `npcId`
  - Load NPC from world pack (personality, role, faction, relationships)
  - Set stage to "dialogue" with NPC portrait + initial greeting
  - Generate contextual greeting based on:
    - Player's relationship with NPC (from relationship system)
    - NPC's disposition and personality
    - Current time of day and location
  - Provide response choices derived from NPC's role:
    - Merchant → "Browse wares", "Ask about rumors", "Leave"
    - Quest giver → "Tell me more", "Accept quest", "Decline"
    - Generic → "Ask about location", "Trade", "Farewell"
- [ ] Create `packages/tools/src/dialogue/advance-dialogue.ts`
  - Accept: `sessionId`, `npcId`, `selectedResponse` or `freeText`
  - Generate NPC's next line based on conversation context
  - Update relationship if significant (warm up from friendly interaction)
  - Provide new response choices
  - Handle dialogue end → return to narrative stage
- [ ] Wire NPC dialogue to trigger shop when appropriate
  - If NPC is merchant + player selects "Browse wares" → `browse_shop` → ShopStage
  - After shop → return to dialogue or narrative

**Files**:

- `packages/tools/src/dialogue/start-dialogue.ts` (new)
- `packages/tools/src/dialogue/advance-dialogue.ts` (new)
- `packages/tools/src/index.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/tools build
```

---

### Sub-Phase 4: Agent Prompts & Tests (3 days)

**Goal**: Agent knows when to use flow tools, comprehensive testing

**Tasks**:

- [ ] Create `packages/prompts/src/raw/deep-agent/engine-flows.md`
  - When to trigger shop flow (player near merchant, expressed interest in buying)
  - When to trigger rest flow (party low HP/stress, end of day, player requests)
  - When to trigger dialogue (NPC interaction, quest advancement)
  - Flow sequence patterns:
    - "Enter town → NPC greets → Dialogue → Shop → Leave → Narrate"
    - "Camp in wilderness → Rest → Random encounter check → Narrate"
  - Never use chat for transactions that have dedicated tools
- [ ] Unit tests for all new tools (shop, rest, dialogue)
- [ ] Integration test: full shop flow (enter shop → browse → buy → leave)
- [ ] Integration test: rest flow (camp → recover → time advance → continue)
- [ ] Manual playtest: 20-minute session with shop and rest encounters

**Files**:

- `packages/prompts/src/raw/deep-agent/engine-flows.md` (new)
- `packages/tools/src/shop/__tests__/browse-shop.test.ts` (new)
- `packages/tools/src/shop/__tests__/buy-item.test.ts` (new)
- `packages/tools/src/rest/__tests__/take-rest.test.ts` (new)
- `packages/tools/src/dialogue/__tests__/start-dialogue.test.ts` (new)

**Verification**:

```bash
pnpm test
pnpm build
```

---

## Deliverables

### Code

- [ ] ShopStage component with buy/sell UI
- [ ] RestStage component with recovery animation
- [ ] 5 new tools: browse_shop, buy_item, sell_item, take_rest, start_dialogue, advance_dialogue
- [ ] Engine flow agent prompt
- [ ] Tests passing

### Documentation

- [ ] CLAUDE.md updated with flow tools
- [ ] Shop/rest/dialogue flow diagrams

---

## Handoff Checklist

Before marking Phase 4 complete:

- [ ] All sub-phases complete
- [ ] Tests passing (`pnpm test`)
- [ ] Build succeeds (`pnpm build`)
- [ ] Shop flow works end-to-end (browse → buy → gold deducted → item in inventory)
- [ ] Rest flow works end-to-end (camp → HP recovered → time advanced)
- [ ] NPC dialogue works (greeting → choices → responses → exit)
- [ ] Agent uses flow tools instead of chat for these activities

**This completes the "Minimum Viable M1" (Phases 1-4)**

---

## Reference

**Existing Code**:

- `packages/tools/src/inventory/` — 9 inventory management tools
- `packages/tools/src/stress/recover-stress.ts` — Stress recovery
- `packages/tools/src/time/advance-time.ts` — Time advancement
- `packages/tools/src/relationships/` — NPC relationship system (5 tools)
- `packages/worlds/src/schema/world.ts` — World pack schema with NPCs, items, locations
- `apps/web/src/components/stage/DialogueStage.tsx` — Existing dialogue display
