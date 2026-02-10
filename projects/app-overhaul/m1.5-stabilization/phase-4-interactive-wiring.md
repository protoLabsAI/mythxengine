# M1.5 Phase 4: Interactive Stage Wiring

**Duration**: 2-3 days
**Dependencies**: Phase 3 complete (agent uses stages and interrupts reliably)
**Parallel Work**: All callbacks can be wired in parallel

---

## Overview

Connect the interactive callbacks in stage components (shop buy, dialogue response, rest continue, combat actions) to the agent and game tools. These stages render but their interactive elements are dead — buttons and clickable responses do nothing.

---

## Item 10: Wire Stage Callbacks

### Problem

`MainStage` at `apps/web/src/components/stage/MainStage.tsx` accepts callbacks:
- `onDialogueResponse?: (responseId: string) => void`
- `onShopBuy?: (itemId: string) => void`
- `onShopLeave?: () => void`
- `onRestContinue?: () => void`
- `onCombatAction?: (action: string) => void`

`SoloView` does not pass these callbacks to `MainStage`. The stage components render but their interactive elements (dialogue response options, shop buy buttons, rest continue button) are non-functional.

### Tasks

#### Dialogue Response Wiring

- [ ] Wire `onDialogueResponse` to submit the player's dialogue choice to the agent
- [ ] When a player clicks a response option in `DialogueStage`, send the selected response as a player action:
  - Option A: Submit via interrupt response (if the dialogue was triggered by a `send_interrupt`)
  - Option B: Send as `[PLAYER:ACTION] dialogue_response: {responseText}` to the agent
  - **Recommended**: Option B for simplicity — the agent receives the choice and narrates the next beat
- [ ] Test: NPC dialogue shows response options → player clicks one → agent continues the conversation with appropriate `set_stage("dialogue")` or `set_stage("narrative")`

#### Shop Wiring

- [ ] Wire `onShopBuy` to execute a purchase:
  - Call the buy item tool (from `packages/tools/src/shop/`) via API or agent
  - Update the shop stage display (refresh gold, mark item as purchased)
  - Show purchase confirmation in the stage (not chat)
- [ ] Wire `onShopLeave` to:
  - Notify the agent the player is leaving the shop
  - Agent transitions to the next narrative scene via `set_stage("narrative")`
- [ ] Test: player can browse shop, buy items, see gold update, and leave

#### Rest Wiring

- [ ] Wire `onRestContinue` to:
  - Notify the agent the rest is complete
  - Agent transitions to the next scene via `set_stage("narrative")`
- [ ] Test: rest stage shows recovery summary → player clicks continue → next scene loads

#### Combat Action Wiring

- [ ] Wire `onCombatAction` from `CombatStage` command menu:
  - When player selects a combat action from the stage's built-in command menu, submit it as a combat action
  - This should work in concert with the `CHOOSE_COMBAT_ACTION` interrupt — the combat stage's command menu IS the interrupt form, or they should be unified
  - If the agent sends a `CHOOSE_COMBAT_ACTION` interrupt during combat, the interrupt overlay should defer to the combat stage's built-in UI (or they should be the same thing)
- [ ] Test: combat stage shows action menu → player selects Attack → agent resolves the attack → combat stage updates

### Callback Implementation Pattern

```typescript
// In SoloSessionContent
const handleDialogueResponse = useCallback((responseId: string) => {
  // Send player choice to agent
  agent.addMessage(`[PLAYER:ACTION] dialogue_response: ${responseId}`);
  runAgentWithContext();
}, [agent, runAgentWithContext]);

const handleShopBuy = useCallback(async (itemId: string) => {
  // Direct tool execution for immediate feedback
  await fetch(`/api/sessions/${sessionId}/tools/buy_item`, {
    method: 'POST',
    body: JSON.stringify({ itemId, characterId }),
  });
  // Agent will be notified via event bus
}, [sessionId, characterId]);

const handleShopLeave = useCallback(() => {
  agent.addMessage('[PLAYER:ACTION] leave_shop');
  runAgentWithContext();
}, [agent, runAgentWithContext]);

const handleRestContinue = useCallback(() => {
  agent.addMessage('[PLAYER:ACTION] rest_complete');
  runAgentWithContext();
}, [agent, runAgentWithContext]);
```

### Files to Modify

- `apps/web/src/components/views/SoloSessionContent.tsx` — implement callbacks
- `apps/web/src/components/views/SoloView.tsx` — pass callbacks through to MainStage
- `apps/web/src/components/stage/MainStage.tsx` — verify callback prop types

### Files for Reference

- `apps/web/src/components/stage/DialogueStage.tsx` — dialogue response handling
- `apps/web/src/components/stage/ShopStage.tsx` — shop buy/leave handling
- `apps/web/src/components/stage/RestStage.tsx` — rest continue handling
- `apps/web/src/components/stage/CombatStage.tsx` — combat action handling
- `packages/tools/src/shop/` — shop tools
- `packages/tools/src/rest/` — rest tools

---

## Verification Commands

```bash
pnpm tsgo --noEmit
pnpm test
pnpm build
```

## Handoff Checklist

- [ ] Dialogue response options clickable and trigger agent continuation
- [ ] Shop buy button purchases items and updates display
- [ ] Shop leave transitions to next scene
- [ ] Rest continue transitions to next scene
- [ ] Combat actions submit from stage UI
- [ ] All interactive stages have working user-facing callbacks
- [ ] No TypeScript errors
- [ ] All existing tests pass

---

## M1.5 Complete When

After Phase 4, the full acceptance criteria from the README should be verified:

- [ ] Full solo session (30+ min) completable without typing in OOC chat
- [ ] Game auto-starts with narrative opening
- [ ] All gameplay through stages and interrupts
- [ ] Chat is OOC-only and clearly labeled
- [ ] All 8 stages work end-to-end
- [ ] All 9 interrupt forms work end-to-end
- [ ] All interactive stage callbacks functional
