# M1 Phase 3: Image Integration

**Duration**: 1 week
**Owner**: Frontend/ML Lead
**Dependencies**: M0 complete (confirmed)
**Parallel Work**: Phase 1, 5, 6 can run simultaneously

---

## Overview

Auto-generate scene images on location changes and NPC portraits on introduction. The image generation WebSocket pipeline (SDXL service) and MediaStage component are **already built**. World pack schema already supports `ImageRef` with generation prompts. This phase creates agent-callable tools that trigger image generation and display results.

---

## What Already Exists

| Component                        | Location                                       | Status          |
| -------------------------------- | ---------------------------------------------- | --------------- |
| SDXL image gen service           | `services/imagegen/`                           | Done            |
| WebSocket image pipeline         | `apps/web/src/hooks/useImageGen.ts`            | Done            |
| MediaStage component             | `apps/web/src/components/stage/MediaStage.tsx` | Done            |
| ImageRef type (with prompt/seed) | `packages/worlds/src/schema/world.ts`          | Done            |
| EntityImages type                | `packages/worlds/src/schema/world.ts`          | Done            |
| ImageRole type                   | `packages/worlds/src/schema/world.ts`          | Done            |
| `set_stage("media")`             | Phase 1 deliverable                            | Pending Phase 1 |
| MediaContent type                | `apps/web/src/components/stage/types.ts`       | Done            |
| SCENE_ENTERED event              | `packages/tools/src/events/channels.ts`        | Done            |

### Image Schema (Already Defined)

```typescript
type ImageRole = "portrait" | "fullBody" | "icon" | "banner" | "scene" | "token";
type ImageEntityType =
  | "world"
  | "archetype"
  | "npc"
  | "monster"
  | "location"
  | "item"
  | "encounter"
  | "faction";

interface ImageRef {
  mediaId?: string;
  url?: string;
  alt: string;
  prompt?: string; // Generation prompt for reproducibility
  seed?: number; // RNG seed for reproducibility
}

interface EntityImages {
  portrait?: ImageRef;
  fullBody?: ImageRef;
  icon?: ImageRef;
  banner?: ImageRef;
  scene?: ImageRef;
  token?: ImageRef;
}
```

---

## Sub-Phases

### Sub-Phase 1: Scene Image Tool (2 days)

**Goal**: Agent-callable tool to generate scene images on location changes

**Tasks**:

- [ ] Create `packages/tools/src/imagegen/generate-scene-image.ts`
  - Accept: `sessionId`, `locationId` (optional), `prompt` (optional), `style` (optional)
  - If `locationId` provided: look up location from world pack, use its `images.scene.prompt` or generate prompt from location description + world aesthetic
  - If `prompt` provided: use directly
  - Send image gen request via WebSocket/API to SDXL service
  - Store result as `ImageRef` on the location entity
  - Emit `IMAGE_GENERATED` event with result URL
  - Call `set_stage("media", { url, mediaType: "image", caption })` to display
- [ ] Add `IMAGE_GENERATED` and `IMAGE_GENERATION_STARTED` to `EventTypes`
- [ ] Add style presets based on world aesthetic:
  ```typescript
  function getStylePrompt(aesthetic: WorldAesthetic): string {
    // "16-bit pixel art, retro RPG style" for default
    // Adapt based on aesthetic.visualStyle, tone, themes
  }
  ```

**Files**:

- `packages/tools/src/imagegen/generate-scene-image.ts` (new)
- `packages/tools/src/events/channels.ts` (extend)
- `packages/tools/src/index.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/tools build
```

---

### Sub-Phase 2: NPC Portrait Tool (2 days)

**Goal**: Generate portraits when NPCs are introduced

**Tasks**:

- [ ] Create `packages/tools/src/imagegen/generate-portrait.ts`
  - Accept: `sessionId`, `npcId`, `style` (optional)
  - Look up NPC from world pack or session state
  - Build portrait prompt from NPC description + species/race + role + world aesthetic
  - Generate via SDXL service
  - Store result as `ImageRef` on NPC entity (`images.portrait`)
  - Return URL for use in DialogueStage portrait field
- [ ] Wire into dialogue flow:
  - When agent calls `set_stage("dialogue", { npcId, npcName, portrait })`:
    - If NPC has cached portrait → use it
    - If no portrait → trigger generation, show placeholder, update when ready
- [ ] Add portrait caching:
  - Check session state for existing portrait before generating
  - Store generated portraits in session for reuse
  - Cache key: `npc:{npcId}:portrait`

**Files**:

- `packages/tools/src/imagegen/generate-portrait.ts` (new)
- `packages/tools/src/index.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/tools build
```

---

### Sub-Phase 3: Auto-Trigger on Location Change (1.5 days)

**Goal**: Automatically generate scene images when the player moves to a new location

**Tasks**:

- [ ] Add location change detection in agent prompt
  - When agent narrates entering a new location → call `generate_scene_image`
  - Instruction: "When the party arrives at a new location, generate a scene image FIRST, then narrate"
- [ ] Create `packages/prompts/src/raw/deep-agent/image-generation.md`
  - When to generate images (new locations, dramatic moments, boss encounters)
  - When NOT to (mid-dialogue, combat rounds, repetitive travel)
  - Style guidance: "16-bit pixel art" default, adapt to world aesthetic
  - Prompt engineering tips for SDXL
- [ ] Handle generation failure gracefully:
  - If SDXL service is unavailable → skip image, continue narration
  - If generation times out (>30s) → show placeholder, continue
  - Never block narrative on image generation

**Files**:

- `packages/prompts/src/raw/deep-agent/image-generation.md` (new)
- `packages/prompts/src/langfuse-executor.ts` (extend)
- `packages/agents/src/rpg-deep-agent.ts` (extend)

**Verification**:

```bash
pnpm --filter @mythxengine/prompts build
pnpm --filter @mythxengine/agents build
```

---

### Sub-Phase 4: Tests & Polish (1.5 days)

**Goal**: Verify end-to-end image generation flow

**Tasks**:

- [ ] Unit test: `generate_scene_image` tool with mocked SDXL service
- [ ] Unit test: `generate_portrait` tool with mocked SDXL service
- [ ] Unit test: Style prompt generation from world aesthetic
- [ ] Integration test: location change → image appears in MediaStage
- [ ] Manual playtest: solo session with image generation
  - Verify scene images appear on location changes
  - Verify NPC portraits appear in dialogue
  - Verify graceful fallback when imagegen service is down

**Files**:

- `packages/tools/src/imagegen/__tests__/generate-scene-image.test.ts` (new)
- `packages/tools/src/imagegen/__tests__/generate-portrait.test.ts` (new)

**Verification**:

```bash
pnpm test
pnpm build
```

---

## Deliverables

### Code

- [ ] `generate_scene_image` shared tool
- [ ] `generate_portrait` shared tool
- [ ] Image generation agent prompt
- [ ] Portrait caching in session state
- [ ] Graceful failure handling
- [ ] Tests passing

### Documentation

- [ ] CLAUDE.md updated with image generation tools
- [ ] World pack image prompt best practices

---

## Risk Mitigation

| Risk                                 | Impact | Mitigation                                     |
| ------------------------------------ | ------ | ---------------------------------------------- |
| Image generation too slow (>10s)     | MEDIUM | Show placeholder, don't block narration        |
| SDXL service unavailable             | LOW    | Graceful skip, log warning                     |
| Poor image quality from auto-prompts | LOW    | Iterate on style presets, allow manual prompts |

---

## Handoff Checklist

Before marking Phase 3 complete:

- [ ] Both tools implemented and tested
- [ ] Agent prompt includes image generation instructions
- [ ] Portrait caching works
- [ ] Graceful failure verified
- [ ] Build succeeds (`pnpm build`)

**Dependent**: Phase 4 (Engine Flows) benefits from image gen for shop/rest scenes

---

## Reference

**Existing Code**:

- `services/imagegen/` — SDXL Docker service
- `apps/web/src/hooks/useImageGen.ts` — WebSocket image gen hook
- `apps/web/src/components/stage/MediaStage.tsx` — Media display component
- `packages/worlds/src/schema/world.ts` — Image types and world pack schema
- `handoffs/025-imagegen-websocket-integration.md` — WebSocket integration details

**Key Insight**: The image pipeline is end-to-end complete. This phase creates agent-facing tools that invoke it.
