# M1 Phase 1: Agent-Driven Stage Control

**Duration**: 1 week (reduced from 2 — stage frontend already complete)
**Owner**: Backend Lead
**Dependencies**: M0 complete (confirmed)
**Parallel Work**: Phase 3, 5, 6 can run simultaneously

---

## Overview

Enable the AI agent to drive UI stage transitions directly via a `set_stage` tool, moving from "chat as interface" to "stage as interface." The frontend stage system (StageContext, all 6 stage components, EventBus STAGE_CHANGE listener) is **already built**. This phase wires the agent to it.

**Reference**: `apps/web/src/contexts/StageContext.tsx`, `apps/web/src/components/stage/types.ts`

---

## What Already Exists

| Component                | Location                                           | Status |
| ------------------------ | -------------------------------------------------- | ------ |
| StageContext + reducer   | `apps/web/src/contexts/StageContext.tsx`           | Done   |
| StageType (6 types)      | `apps/web/src/components/stage/types.ts`           | Done   |
| StageContent union type  | `apps/web/src/components/stage/types.ts`           | Done   |
| StageChangeEvent payload | `apps/web/src/components/stage/types.ts`           | Done   |
| MainStage switcher       | `apps/web/src/components/stage/MainStage.tsx`      | Done   |
| NarrativeStage           | `apps/web/src/components/stage/NarrativeStage.tsx` | Done   |
| DialogueStage            | `apps/web/src/components/stage/DialogueStage.tsx`  | Done   |
| MediaStage               | `apps/web/src/components/stage/MediaStage.tsx`     | Done   |
| CombatStage              | `apps/web/src/components/stage/CombatStage.tsx`    | Done   |
| RollStage                | `apps/web/src/components/stage/RollStage.tsx`      | Done   |
| WelcomeStage             | `apps/web/src/components/stage/WelcomeStage.tsx`   | Done   |
| EventBus (STAGE_CHANGE)  | `apps/web/src/contexts/EventBusContext.tsx`        | Done   |
| Auto-combat detection    | StageContext lines 211-237                         | Done   |
| GamePhase type           | `packages/types/src/game/state.ts`                 | Done   |

---

## Sub-Phases

### Sub-Phase 1: `set_stage` Tool (2 days)

**Goal**: Create a shared tool that emits STAGE_CHANGE events

**Tasks**:

- [ ] Create `packages/tools/src/stage/set-stage.ts`
  - Accept `sessionId`, `stage` (StageType), `content` (StageContent-like), `pushHistory` (boolean)
  - Validate stage type against allowed values
  - Emit `STAGE_CHANGE` event via EventBus
  - Also update `EngineState.phase` to match (map StageType → GamePhase)
  - Return confirmation with stage and content
- [ ] Add `STAGE_CHANGED` to `EventTypes` in `packages/tools/src/events/channels.ts`
- [ ] Export tool from `packages/tools/src/index.ts`
- [ ] Add tool to agent toolkit in `packages/agents/src/rpg-deep-agent.ts`

**Files**:

- `packages/tools/src/stage/set-stage.ts` (new)
- `packages/tools/src/events/channels.ts` (extend)
- `packages/tools/src/index.ts` (extend)
- `packages/agents/src/rpg-deep-agent.ts` (extend)

**Stage-to-Phase Mapping**:

```typescript
const STAGE_TO_PHASE: Record<StageType, GamePhase> = {
  welcome: { mode: "EXPLORATION" },
  narrative: { mode: "EXPLORATION" },
  dialogue: { mode: "DIALOGUE", npcId: "" }, // npcId from content
  media: { mode: "SCENE_TRANSITION" },
  combat: { mode: "COMBAT", turnIndex: 0 },
  roll: { mode: "EXPLORATION" }, // rolls happen within other phases
};
```

**Tool Schema**:

```typescript
export const SetStageInputSchema = z.object({
  sessionId: z.string().describe("Session ID"),
  stage: z
    .enum(["welcome", "narrative", "dialogue", "media", "combat", "roll"])
    .describe("Target stage type"),
  content: z
    .object({
      title: z.string().optional(),
      text: z.string().optional(),
      npcId: z.string().optional(),
      npcName: z.string().optional(),
      portrait: z.string().optional(),
      responses: z.array(z.string()).optional(),
      url: z.string().optional(),
      mediaType: z.enum(["image", "video"]).optional(),
      caption: z.string().optional(),
      location: z.string().optional(),
    })
    .optional()
    .describe("Content for the stage"),
  pushHistory: z.boolean().default(true).describe("Whether to push to stage history"),
});
```

**Verification**:

```bash
pnpm --filter @mythxengine/tools test
pnpm build
```

---

### Sub-Phase 2: Agent Prompt Updates (1 day)

**Goal**: Instruct agent to use stages instead of dumping everything into chat

**Tasks**:

- [ ] Create `packages/prompts/src/raw/deep-agent/stage-control.md`
  - Instructions for when to use each stage type
  - Narrative → NarrativeStage for scene descriptions
  - NPC dialogue → DialogueStage with portrait and responses
  - Location changes → MediaStage (if image available) then NarrativeStage
  - Combat → CombatStage (already auto-detected, but agent should also call set_stage)
  - Roll outcomes → RollStage for dramatic display
  - Pattern: "emit stage first, THEN narrate in chat if needed"
- [ ] Update agent system prompt assembly to include stage-control prompt
- [ ] Add prompt to `packages/prompts/src/langfuse-executor.ts` file map
- [ ] Register in `packages/prompts/src/generated/prompt-names.ts`

**Files**:

- `packages/prompts/src/raw/deep-agent/stage-control.md` (new)
- `packages/agents/src/rpg-deep-agent.ts` (extend)
- `packages/prompts/src/langfuse-executor.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/prompts build
pnpm --filter @mythxengine/agents build
```

---

### Sub-Phase 3: EventBus Bridge — Agent → Frontend (2 days)

**Goal**: Ensure agent tool events reach the frontend StageContext

**Tasks**:

- [ ] Verify WebSocket event routing delivers STAGE_CHANGED events to the browser
  - Check `apps/web/server.ts` event routing (see handoff 025 for pattern)
  - The EventBus context already listens on "game" channel for STAGE_CHANGE
  - May need to map STAGE_CHANGED tool event → STAGE_CHANGE EventBus event
- [ ] Create `apps/web/src/hooks/use-stage-events.ts` if needed
  - Subscribe to STAGE_CHANGED events from WebSocket
  - Dispatch to StageContext via EventBus
  - Handle content type mapping (tool output → StageContent)
- [ ] Test full flow: agent calls `set_stage` → event → WebSocket → StageContext → MainStage renders
- [ ] Verify history stack works (back navigation after agent stage changes)

**Files**:

- `apps/web/src/hooks/use-stage-events.ts` (new, if needed)
- `apps/web/server.ts` (verify routing)

**Verification**:

```bash
# Manual test: start session, verify stage changes from agent
pnpm dev
# Navigate to solo session, verify stages change
```

---

### Sub-Phase 4: Tests & Integration (2 days)

**Goal**: Comprehensive test coverage and manual verification

**Tasks**:

- [ ] Write unit tests for `set-stage.ts` tool
  - Test each stage type with appropriate content
  - Test invalid stage type rejection
  - Test STAGE_CHANGED event emission
  - Test GamePhase sync
- [ ] Write integration test: solo session flow
  - Create session → agent calls set_stage("narrative") → verify state
  - Stage transitions chain: welcome → narrative → dialogue → combat
- [ ] Manual playtest: 10-minute solo session
  - Verify stages change without chat input
  - Verify back navigation works
  - Verify combat auto-detection still works alongside set_stage

**Files**:

- `packages/tools/src/stage/__tests__/set-stage.test.ts` (new)

**Verification**:

```bash
pnpm test
pnpm build
```

---

## Deliverables

### Code

- [ ] `set_stage` shared tool implemented
- [ ] STAGE_CHANGED event type added
- [ ] Agent prompt for stage-driven narration
- [ ] Event routing verified end-to-end
- [ ] Tests passing

### Documentation

- [ ] `CLAUDE.md` updated with `set_stage` tool
- [ ] Stage-to-Phase mapping documented

### Verification Artifacts

- [ ] Unit tests passing
- [ ] Manual playtest completed
- [ ] Build succeeds (`pnpm build`)
- [ ] Type check clean (`pnpm typecheck:fast`)

---

## Handoff Checklist

Before marking Phase 1 complete:

- [ ] All sub-phases complete
- [ ] Tests passing (`pnpm test`)
- [ ] Type check clean (`pnpm typecheck:fast`)
- [ ] Build succeeds (`pnpm build`)
- [ ] PR merged to main
- [ ] Stage transitions work in solo mode without chat
- [ ] Team notified

**Next Phase**: [Phase 2: Multi-Player Interrupts](./phase-2-multiplayer-interrupts.md)

---

## Reference

**Existing Code**:

- `apps/web/src/contexts/StageContext.tsx` — Frontend stage state management
- `apps/web/src/components/stage/types.ts` — Stage types and content interfaces
- `packages/types/src/game/state.ts` — GamePhase type
- `packages/tools/src/events/channels.ts` — EventBus event types

**Key Insight**: The frontend is ready. This phase is 80% backend tooling, 20% wiring.
