# M1.5 Phase 3: Agent Behavior Alignment

**Duration**: 2-3 days
**Dependencies**: Phase 2 complete (SoloView rendering, CommandBar wired, auto-start working)
**Parallel Work**: Items 7, 8, and 9 can run in parallel

---

## Overview

Ensure the agent drives gameplay through stages and interrupts, never through chat. Add an output post-processor to suppress narrative text from the OOC chat drawer. Revise prompts for opening behavior and stage-first narration. Remove dead CopilotKit action stubs.

---

## Item 7: Output Post-Processor

### Problem

When the agent calls `set_stage("narrative", { text: "You enter a dark cave..." })` AND writes descriptive text in its response, both appear — the stage shows the narration AND the chat drawer shows the same text. The stage IS the narration; the chat should not echo it.

### Tasks

- [ ] In the chat message rendering pipeline (likely `ChatInterface` or the message display logic), detect when an agent response message was preceded by a `set_stage` tool call in the same turn
- [ ] When detected, suppress the agent's text response from rendering in the OOC chat drawer
- [ ] Only show agent messages in chat when:
  - No preceding `set_stage` tool call in the same turn (genuine OOC response)
  - The message starts with an OOC indicator (e.g., "[OOC]" or similar)
  - The message is a response to a player's OOC chat message
- [ ] Extend the existing `isToolResult()` detector at `apps/web/src/lib/tool-result-detector.ts` or create a new filter
- [ ] This should be ~50 lines of frontend logic — check the messages array for tool calls before each assistant message
- [ ] Test: agent calls `set_stage` then writes text → text appears in stage, NOT in chat
- [ ] Test: agent writes text without `set_stage` → text appears in chat (OOC response)
- [ ] Test: agent answers a rules question in chat → appears in chat normally

### Files to Modify

- `apps/web/src/components/chat-interface.tsx` — message filtering/display logic
- `apps/web/src/lib/tool-result-detector.ts` — extend or create new filter

### Files for Reference

- `apps/web/src/hooks/use-rpg-agent.ts` — how agent messages arrive

---

## Item 8: Revise Agent System Prompts

### Problem

The existing stage-control prompt at `packages/prompts/src/raw/deep-agent/stage-control.md` already says "Always emit a stage change BEFORE narrating in chat" and "Do NOT dump scene descriptions into chat." But it needs strengthening, and new behaviors need to be added for auto-start and session recap.

### Tasks

- [ ] **Strengthen stage-first instructions**:
  - "You MUST use `set_stage` for ALL narrative content. Your text responses go to the OOC chat drawer which players may not see."
  - "Scene descriptions → `set_stage('narrative', { text, title, location })`"
  - "NPC dialogue → `set_stage('dialogue', { npcName, text, responses })`"
  - "Dramatic dice rolls → `set_stage('roll', { expression, rolls, total, outcome })`"
  - "Shop encounters → `set_stage('shop', { shopName, items, playerGold })`"
  - "Rest scenes → `set_stage('rest', { restType, durationHours, partyStatus })`"
  - "Your text response after a stage change should be minimal or empty — the stage shows the content."

- [ ] **Add auto-start behavior**:
  - "When you receive a `[SYSTEM:START] new_session=true` message, this is the game beginning. Immediately:"
    - "1. Load the world summary"
    - "2. Call `set_stage('narrative')` with the world's opening scene — set the mood, describe the starting location, introduce the situation"
    - "3. Then call `send_interrupt(type: 'SELECTION')` with archetype choices for character creation, OR begin the narrative character creation flow"
    - "4. Do NOT greet the player in chat. The stage IS the greeting."
  - "When you receive a `[SYSTEM:START] continued_session=true` message:"
    - "1. Load the session state and search recent notes"
    - "2. Call `set_stage('narrative')` with a 'Previously on...' recap: summarize where the party is, what happened last, and what situation they face now"
    - "3. Then present the current scene and prompt for action via interrupt"

- [ ] **Add player input instructions**:
  - "When you need player input, ALWAYS use `send_interrupt` with the appropriate type:"
    - "Exploration choices → `PROPOSE_ACTION`"
    - "Combat turn → `CHOOSE_COMBAT_ACTION`"
    - "Multiple choice → `SELECTION`"
    - "Yes/no → `CONFIRMATION`"
    - "Open-ended → `FREE_TEXT`"
    - "Dice test → `ROLL_TEST`"
  - "Do NOT ask questions in chat text. The interrupt overlay IS the question."

- [ ] **Character creation as narrative**:
  - "Character creation is part of the opening narrative. Present archetype choices as a SELECTION interrupt embedded in the story."
  - "Name entry is a FREE_TEXT interrupt."
  - "Final confirmation is a CONFIRMATION interrupt with the character summary in the prompt."
  - "The player should feel like they're already playing, not filling out a form."

### Files to Modify

- `packages/prompts/src/raw/deep-agent/stage-control.md` — strengthen and add auto-start
- `packages/prompts/src/raw/deep-agent/gameplay.md` — add interrupt-first player input rules (if exists)
- `packages/prompts/src/raw/deep-agent/` — create new prompt file for session-opening if needed

### Files for Reference

- `packages/agents/src/rpg-deep-agent.ts` — how prompts are composed into system message
- `packages/prompts/src/index.ts` — prompt registry/exports
- `packages/tools/src/interrupts/send-interrupt.ts` — interrupt types and schema

---

## Item 9: Remove Dead CopilotKit Actions

### Problem

`apps/web/src/hooks/use-game-event-actions.tsx` registers 6 CopilotKit frontend actions that are all `disabled: true` with empty handlers: `showDiceRoll`, `showTestOutcome`, `showAttackResult`, `showCharacterUpdate`, `showStressChange`, `showClockTick`. These served no purpose and represent dead code from a failed CopilotKit integration approach.

### Tasks

- [ ] Remove or empty the `use-game-event-actions.tsx` hook entirely
- [ ] Remove the `GameEventActionsRegistrar` component from wherever it's rendered (likely in providers or layout)
- [ ] Remove imports of this hook/component from parent files
- [ ] Game events now render through:
  - Stage changes for dramatic moments (dice → Roll stage, combat → Combat stage)
  - Status rail updates via `GameStateContext` for routine state changes (HP, stress, conditions)
  - The WebSocket EventBus consumers handle all event delivery (Phase 1 consolidation)
- [ ] Verify no other code references these disabled actions
- [ ] Test: no regressions after removal

### Files to Modify

- `apps/web/src/hooks/use-game-event-actions.tsx` — remove or empty
- `apps/web/src/app/providers.tsx` or wherever `GameEventActionsRegistrar` is rendered — remove
- Any imports referencing these

---

## Verification Commands

```bash
pnpm tsgo --noEmit
pnpm test
pnpm build
```

## Handoff Checklist

- [ ] Agent narrative appears in stages, not in OOC chat
- [ ] New session auto-opens with narrative stage (no chat preamble)
- [ ] Continued session opens with recap narrative stage
- [ ] Player input collected via interrupts, not chat
- [ ] Dead CopilotKit actions removed
- [ ] Character creation flows through narrative + interrupts
- [ ] No TypeScript errors
- [ ] All existing tests pass
