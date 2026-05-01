# M1 Phase 5: Scene Framing

**Duration**: 3 days (reduced from 1 week — all 3 tools already exist)
**Owner**: Frontend Lead
**Dependencies**: M0 complete (confirmed)
**Parallel Work**: Phase 1, 3, 6 can run simultaneously

---

## Overview

Surface the existing scene framing tools in the GM view. The backend tools (`analyze_scene`, `suggest_scene_cut`, `frame_scene`) are **already implemented** and tested. This phase is purely frontend: build a pacing panel in GMView that displays scene analysis and suggestions.

---

## What Already Exists

### Scene Framing Tools (ALL Complete)

| Tool                | Location                                                | Status |
| ------------------- | ------------------------------------------------------- | ------ |
| `analyze_scene`     | `packages/tools/src/scene-framing/analyze-scene.ts`     | Done   |
| `suggest_scene_cut` | `packages/tools/src/scene-framing/suggest-scene-cut.ts` | Done   |
| `frame_scene`       | `packages/tools/src/scene-framing/frame-scene.ts`       | Done   |

### analyze_scene Output

```typescript
interface AnalyzeSceneOutput {
  sceneType: string; // "combat" | "investigation" | "conversation" | "travel" | "default"
  pacing: "good" | "dragging" | "rushed";
  analysis: {
    minutesInScene: number;
    playerEnergy: string;
    thresholdNormal: number;
    thresholdLong: number;
  };
  suggestions: string[]; // Contextual suggestions
  recommendation: string; // Summary recommendation
}
```

### Pacing Thresholds (Built Into Tool)

| Scene Type    | Normal | Long (Dragging) |
| ------------- | ------ | --------------- |
| Combat        | 20 min | 35 min          |
| Investigation | 15 min | 25 min          |
| Conversation  | 10 min | 20 min          |
| Travel        | 5 min  | 10 min          |
| Default       | 15 min | 25 min          |

---

## Sub-Phases

### Sub-Phase 1: Scene Pacing Panel Component (2 days)

**Goal**: Visual panel in GMView showing real-time scene analysis

**Tasks**:

- [ ] Create `apps/web/src/components/game/ScenePacingPanel.tsx`
  - Pacing indicator: green (good) / yellow (rushed) / red (dragging)
  - Scene timer: how long in current scene (real-time)
  - Scene type badge (combat, investigation, conversation, travel)
  - Suggestions list when pacing is off
  - Recommendation text
  - Compact design — fits in GMView right sidebar
- [ ] Create `apps/web/src/hooks/use-scene-pacing.ts`
  - Track scene start time (reset when stage changes)
  - Periodically call `analyze_scene` (every 30s or on stage change)
  - Expose pacing state to component
  - Detect player energy from response time patterns:
    - < 5s average response → "high"
    - 5-15s → "medium"
    - > 15s → "low"
- [ ] Integrate into GMView:
  - Add ScenePacingPanel to right sidebar (below GMToolsPanel)
  - Only visible in GM view (not player/solo — agent handles pacing internally)
- [ ] Create Storybook story for ScenePacingPanel:
  - Variants: good pacing, dragging, rushed
  - Different scene types

**Files**:

- `apps/web/src/components/game/ScenePacingPanel.tsx` (new)
- `apps/web/src/hooks/use-scene-pacing.ts` (new)
- `apps/web/src/components/views/GMView.tsx` (extend)
- `stories/Game/ScenePacingPanel.stories.tsx` (new)

**Verification**:

```bash
pnpm build
pnpm storybook  # Verify story renders
```

---

### Sub-Phase 2: Agent Auto-Pacing (1 day)

**Goal**: Agent uses scene framing tools automatically in solo mode

**Tasks**:

- [ ] Create `packages/prompts/src/raw/deep-agent/scene-pacing.md`
  - Instructions for automatic pacing in solo mode
  - "Call analyze_scene every 2-3 exchanges to check pacing"
  - "If pacing is 'dragging': call suggest_scene_cut and act on the best suggestion"
  - "If pacing is 'rushed': slow down, add sensory details, let moments breathe"
  - "Use frame_scene when transitioning to new locations"
  - "Never mention pacing tools to the player — just act on them"
- [ ] Wire prompt into agent system prompt for solo mode
- [ ] Test: verify agent calls analyze_scene periodically during solo play

**Files**:

- `packages/prompts/src/raw/deep-agent/scene-pacing.md` (new)
- `packages/agents/src/rpg-deep-agent.ts` (extend)
- `packages/prompts/src/langfuse-executor.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/prompts build
pnpm --filter @mythxengine/agents build
```

---

## Deliverables

### Code

- [ ] ScenePacingPanel component
- [ ] useScenePacing hook
- [ ] GMView integration
- [ ] Agent auto-pacing prompt
- [ ] Storybook story

### Documentation

- [ ] Scene pacing usage in CLAUDE.md

---

## Handoff Checklist

Before marking Phase 5 complete:

- [ ] ScenePacingPanel renders in GMView
- [ ] Pacing indicator updates in real-time
- [ ] Agent uses scene framing tools in solo mode
- [ ] Storybook story passes
- [ ] Build succeeds (`pnpm build`)

---

## Reference

**Existing Code**:

- `packages/tools/src/scene-framing/analyze-scene.ts` — Pacing analysis (complete)
- `packages/tools/src/scene-framing/suggest-scene-cut.ts` — Cut suggestions (complete)
- `packages/tools/src/scene-framing/frame-scene.ts` — Scene descriptions (complete)
- `apps/web/src/components/views/GMView.tsx` — Target for integration

**Key Insight**: All three tools are production-ready. This phase is 100% frontend + prompting. Lowest risk phase in M1.
