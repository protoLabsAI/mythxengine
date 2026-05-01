# M1 Phase 2: Multi-Player Interrupts + AI Party

**Duration**: 1.5 weeks (reduced from 2 — interrupt frontend + turn tools already exist)
**Owner**: Backend Lead
**Dependencies**: Phase 1 (Agent Stage Control)
**Parallel Work**: Phase 5, 6 can run simultaneously

---

## Overview

Wire the existing interrupt UI system and turn-based tools to support all interrupt patterns (SINGLE_PLAYER, ALL_SIMULTANEOUS, ALL_SEQUENTIAL), and make AI party members auto-respond in solo mode. The interrupt frontend (9 form types, InterruptOverlay, InterruptRouter) and turn tools (8 tools) are **already built**.

---

## What Already Exists

### Interrupt Frontend (Complete)

| Component            | Location                                                  | Status |
| -------------------- | --------------------------------------------------------- | ------ |
| InterruptOverlay     | `apps/web/src/components/interrupts/InterruptOverlay.tsx` | Done   |
| InterruptRouter      | `apps/web/src/components/interrupts/InterruptRouter.tsx`  | Done   |
| InterruptContext     | `apps/web/src/contexts/InterruptContext.tsx`              | Done   |
| 9 interrupt forms    | `apps/web/src/components/interrupts/forms/`               | Done   |
| EventBus integration | INTERRUPT_REQUEST/RESPONSE/TIMEOUT/CANCEL                 | Done   |

### InterruptTypes Already Defined

- `PROPOSE_ACTION`, `CHOOSE_COMBAT_ACTION`, `ROLL_TEST`
- `CONFIRMATION`, `SELECTION`, `FREE_TEXT`
- `PUSH_ROLL`, `RESIST_CONSEQUENCE`, `SET_POSITION_EFFECT`

### Turn Tools (Complete)

| Tool                      | Location                                              | Status |
| ------------------------- | ----------------------------------------------------- | ------ |
| `start_turns`             | `packages/tools/src/turns/start-turns.ts`             | Done   |
| `advance_turn`            | `packages/tools/src/turns/advance-turn.ts`            | Done   |
| `end_turns`               | `packages/tools/src/turns/end-turns.ts`               | Done   |
| `get_current_turn`        | `packages/tools/src/turns/get-current-turn.ts`        | Done   |
| `request_player_input`    | `packages/tools/src/turns/request-player-input.ts`    | Done   |
| `get_ai_player_context`   | `packages/tools/src/turns/get-ai-player-context.ts`   | Done   |
| `submit_ai_player_action` | `packages/tools/src/turns/submit-ai-player-action.ts` | Done   |
| `submit_player_action`    | `packages/tools/src/turns/submit-player-action.ts`    | Done   |

### AI Control Modes (Complete)

| Component             | Location                                               | Status |
| --------------------- | ------------------------------------------------------ | ------ |
| ControlModeSelector   | `apps/web/src/components/game/ControlModeSelector.tsx` | Done   |
| AISuggestionsPanel    | `apps/web/src/components/game/AISuggestionsPanel.tsx`  | Done   |
| useAISuggestions hook | `apps/web/src/hooks/use-ai-suggestions.ts`             | Done   |
| useParticipantContext | `apps/web/src/hooks/use-participant-context.ts`        | Done   |
| assist-mode prompt    | `packages/prompts/src/raw/deep-agent/assist-mode.md`   | Done   |

---

## Sub-Phases

### Sub-Phase 1: Interrupt Coordinator Pattern (3 days)

**Goal**: Define interrupt routing patterns and create coordinator logic in the agent

**Tasks**:

- [ ] Create `packages/agents/src/interrupt-coordinator.ts`
  - Define `InterruptPattern` type: `SINGLE_PLAYER | ALL_SIMULTANEOUS | ALL_SEQUENTIAL`
  - `coordinateInterrupt(pattern, participants, interrupt)` function
  - For SINGLE_PLAYER: emit INTERRUPT_REQUEST to one player, wait for response
  - For ALL_SIMULTANEOUS: emit to all, collect responses, use first or majority
  - For ALL_SEQUENTIAL: emit to each in order, wait between
  - Timeout handler: if no response in N seconds, use default
- [ ] Create interrupt pattern config per interrupt type:
  ```typescript
  const INTERRUPT_PATTERNS: Record<InterruptType, InterruptPattern> = {
    PROPOSE_ACTION: "SINGLE_PLAYER", // One player decides their action
    CHOOSE_COMBAT_ACTION: "SINGLE_PLAYER", // Current combatant only
    ROLL_TEST: "SINGLE_PLAYER", // Character being tested
    CONFIRMATION: "SINGLE_PLAYER", // Who needs to confirm
    SELECTION: "SINGLE_PLAYER", // Who needs to select
    FREE_TEXT: "SINGLE_PLAYER", // Who provides input
    PUSH_ROLL: "SINGLE_PLAYER", // Character pushing
    RESIST_CONSEQUENCE: "SINGLE_PLAYER", // Character resisting
    SET_POSITION_EFFECT: "ALL_SIMULTANEOUS", // GM + player negotiate
  };
  ```
- [ ] Add timeout configuration: default 30s for human, 5s for AI

**Files**:

- `packages/agents/src/interrupt-coordinator.ts` (new)

**Verification**:

```bash
pnpm --filter @mythxengine/agents build
```

---

### Sub-Phase 2: AI Player Auto-Response (3 days)

**Goal**: AI party members auto-respond to interrupts in solo mode

**Tasks**:

- [ ] Extend `packages/agents/src/ai-player-subagent.ts` (or create if not exists)
  - Accept interrupt context (type, prompt, choices, character state)
  - Use AI persona traits (`playstyle`, `talkativeness`, `personalityNotes`) to inform response
  - Generate contextually appropriate response based on interrupt type:
    - PROPOSE_ACTION → Choose action fitting persona
    - CHOOSE_COMBAT_ACTION → Tactical/roleplay choice based on playstyle
    - ROLL_TEST → Auto-accept (AI doesn't decline rolls)
    - PUSH_ROLL → Reckless personas push more; cautious personas rarely
    - RESIST_CONSEQUENCE → Always resist severe, sometimes resist moderate
  - Return structured response matching interrupt form output
- [ ] Create `packages/prompts/src/raw/deep-agent/ai-player-response.md`
  - Instructions for AI player behavior during interrupts
  - Persona-specific response guidelines
  - "Think like this character" prompting strategy
- [ ] Wire into interrupt flow:
  - When interrupt targets an AI player → skip UI, call subagent
  - Subagent response → submit via `submit_ai_player_action`
  - Add small delay (0.5-2s) for natural feel (don't instant-respond)

**Files**:

- `packages/agents/src/ai-player-subagent.ts` (extend/create)
- `packages/prompts/src/raw/deep-agent/ai-player-response.md` (new)
- `packages/agents/src/rpg-deep-agent.ts` (wire subagent)

**Verification**:

```bash
pnpm --filter @mythxengine/agents test
pnpm --filter @mythxengine/agents build
```

---

### Sub-Phase 3: Default & Timeout Handling (2 days)

**Goal**: Graceful handling when players don't respond

**Tasks**:

- [ ] Add default response generation per interrupt type:
  ```typescript
  function getDefaultResponse(type: InterruptType, context: InterruptContext): InterruptResponse {
    switch (type) {
      case "CHOOSE_COMBAT_ACTION":
        return { action: "defend" };
      case "PROPOSE_ACTION":
        return { action: "wait and observe" };
      case "PUSH_ROLL":
        return { push: false };
      case "RESIST_CONSEQUENCE":
        return { resist: false };
      case "CONFIRMATION":
        return { confirmed: false };
      // etc.
    }
  }
  ```
- [ ] Add timeout event handling in InterruptCoordinator
  - On timeout: use default response + notify via stage/chat
  - "Kira hesitates... (default: defend)"
- [ ] Add visual countdown in InterruptOverlay (already has timeout UI)
  - Verify existing timeout countdown works end-to-end
  - Wire timeout event → coordinator → default response

**Files**:

- `packages/agents/src/interrupt-coordinator.ts` (extend)
- `packages/agents/src/defaults.ts` (new)

**Verification**:

```bash
pnpm --filter @mythxengine/agents test
```

---

### Sub-Phase 4: Solo Mode Integration & Tests (2 days)

**Goal**: End-to-end solo mode with AI party responding to interrupts

**Tasks**:

- [ ] Integration test: solo combat round
  - Agent starts combat → interrupts fire for each party member
  - Human player gets UI interrupt → responds
  - AI party members auto-respond via subagent
  - Combat resolves, next turn advances
- [ ] Integration test: simultaneous interrupt
  - SET_POSITION_EFFECT → both GM (AI) and player respond
  - Verify responses are collected and applied
- [ ] Manual playtest: 15-minute solo combat session
  - Verify AI party members respond naturally
  - Verify timeouts produce sensible defaults
  - Verify interrupt overlay shows for human player only
- [ ] Update `CLAUDE.md` with interrupt patterns documentation

**Files**:

- `packages/agents/src/__tests__/interrupt-coordinator.test.ts` (new)
- `packages/agents/src/__tests__/ai-player-subagent.test.ts` (new)
- `CLAUDE.md` (update)

**Verification**:

```bash
pnpm test
pnpm build
```

---

## Deliverables

### Code

- [ ] InterruptCoordinator with 3 pattern types
- [ ] AI player subagent auto-response
- [ ] Default/timeout response handling
- [ ] Tests passing

### Documentation

- [ ] Interrupt pattern documentation in CLAUDE.md
- [ ] AI player behavior guide

### Verification Artifacts

- [ ] Unit tests for coordinator and subagent
- [ ] Manual playtest: solo combat works end-to-end
- [ ] Build succeeds
- [ ] Type check clean

---

## Risk Mitigation

| Risk                      | Impact | Mitigation                             |
| ------------------------- | ------ | -------------------------------------- |
| AI player latency >5s     | HIGH   | Use Haiku model for AI player subagent |
| AI responses feel robotic | MEDIUM | Persona-driven prompts, small delays   |
| Interrupt race conditions | MEDIUM | Sequential coordinator with locks      |

---

## Handoff Checklist

Before marking Phase 2 complete:

- [ ] All sub-phases complete
- [ ] Tests passing (`pnpm test`)
- [ ] Build succeeds (`pnpm build`)
- [ ] Solo combat session works end-to-end
- [ ] AI party members respond to all 9 interrupt types
- [ ] Timeout handling verified

**Next Phase**: [Phase 4: Engine-Driven Flows](./phase-4-engine-flows.md) (depends on Phase 1+2)

---

## Reference

**Existing Code**:

- `apps/web/src/contexts/InterruptContext.tsx` — Frontend interrupt state
- `apps/web/src/components/interrupts/` — All interrupt form components
- `packages/tools/src/turns/` — 8 turn management tools
- `packages/tools/src/turns/get-ai-player-context.ts` — AI player context for decisions
- `packages/agents/src/rpg-deep-agent.ts` — Main agent with subagent support

**Key Insight**: Frontend interrupt system is feature-complete. This phase is entirely backend: coordinator logic + AI player intelligence.
