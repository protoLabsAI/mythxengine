# World Gen Visual Descriptions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make image generation first-class in world generation — every entity gets a `visualDescription` field and pre-baked images at world creation time.

**Architecture:** All 6 generators use JSON output with Zod validation. The `visualDescription` field already exists in every entity schema (optional). Add it to JSON output templates in generation prompts, then expand `generate_world_images` to handle all entity types.

**Tech Stack:** TypeScript, Zod, pixelgen HTTP API, existing image prompt templates

**Spec:** `docs/superpowers/specs/2026-03-26-world-gen-visual-descriptions-design.md`

---

## File Structure

### Modified Files

| File                                                   | Changes                                         |
| ------------------------------------------------------ | ----------------------------------------------- |
| `packages/tools/src/generation/generate-archetypes.ts` | Add `visualDescription` to JSON output template |
| `packages/tools/src/generation/generate-npcs.ts`       | Add `visualDescription` to JSON output template |
| `packages/tools/src/generation/generate-locations.ts`  | Add `visualDescription` to JSON output template |
| `packages/tools/src/generation/generate-monsters.ts`   | Add `visualDescription` to JSON output template |
| `packages/tools/src/generation/generate-items.ts`      | Add `visualDescription` to JSON output template |
| `packages/tools/src/generation/generate-factions.ts`   | Add `visualDescription` to JSON output template |
| `packages/tools/src/imagegen/generate-world-images.ts` | Expand to all 6 entity types                    |
| `packages/tools/src/imagegen/defaults.ts`              | Add `banner` resolution preset                  |

---

### Task 1: Add visualDescription to All 6 Generator Prompts

**Files:**

- Modify: All 6 `generate-*.ts` files listed above

For each generator, two changes:

**Change A — Add guidance to system prompt.** After the design guidelines section, add:

For archetypes:

```
- Include a visualDescription: one sentence describing the physical appearance of a typical member (build, clothing, equipment, distinguishing visual traits). This is used for portrait generation.
```

For NPCs:

```
- Include a visualDescription: one sentence describing their shoulders-up appearance (face, expression, clothing, distinguishing features). This is used for portrait generation.
```

For locations:

```
- Include a visualDescription: one sentence describing what the place looks like (architecture, lighting, key visual features). This is used for scene image generation.
```

For monsters:

```
- Include a visualDescription: one sentence describing their physical appearance (size, shape, coloring, distinguishing features). This is used for portrait generation.
```

For items:

```
- Include a visualDescription: one sentence describing the physical object (shape, material, color, distinguishing markings). This is used for item art generation.
```

For factions:

```
- Include a visualDescription: one sentence describing their visual identity (banner colors, emblem, symbols, typical dress). This is used for banner image generation.
```

**Change B — Add field to JSON output template.** In the JSON example object in each user prompt, add:

```json
"visualDescription": "One sentence physical appearance for image generation"
```

Place it right after the `"description"` field in each template.

- [ ] **Step 1: Read and modify generate-archetypes.ts**

Read the file. Find the JSON output template. Add `visualDescription` to both the system prompt guidelines and the JSON example object.

- [ ] **Step 2: Read and modify generate-npcs.ts**

Same pattern.

- [ ] **Step 3: Read and modify generate-locations.ts**

Same pattern.

- [ ] **Step 4: Read and modify generate-monsters.ts**

Same pattern.

- [ ] **Step 5: Read and modify generate-items.ts**

Same pattern.

- [ ] **Step 6: Read and modify generate-factions.ts**

Same pattern.

- [ ] **Step 7: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 8: Commit**

```bash
git add packages/tools/src/generation/generate-*.ts
git commit -m "feat(worldgen): add visualDescription to all entity generation prompts"
```

---

### Task 2: Expand generate_world_images to All Entity Types

**Files:**

- Modify: `packages/tools/src/imagegen/generate-world-images.ts`
- Modify: `packages/tools/src/imagegen/defaults.ts`

- [ ] **Step 1: Add banner resolution to defaults.ts**

In `RESOLUTION_PRESETS`, the `wide` preset (1024x576) already exists. Add an alias:

```typescript
export const RESOLUTION_PRESETS = {
  scene: { width: 1024, height: 768 },
  portrait: { width: 768, height: 768 },
  icon: { width: 768, height: 768 },
  wide: { width: 1024, height: 576 },
  banner: { width: 1024, height: 576 },
  square: { width: 1024, height: 1024 },
} as const;
```

- [ ] **Step 2: Read the current generate-world-images.ts**

Read the full file to understand the current archetype-only loop structure.

- [ ] **Step 3: Refactor to support all entity types**

The current code has a `for (const entityType of entityTypes)` loop with only an archetype branch. Expand it with branches for all 6 types.

**Entity type configuration:**

```typescript
const ENTITY_CONFIG: Record<
  string,
  {
    imageRole: string;
    template: ImageType;
    resolution: keyof typeof RESOLUTION_PRESETS;
    getEntities: (
      pack: WorldPack
    ) => Array<{ id: string; name: string; visualDescription?: string; description?: string }>;
  }
> = {
  archetype: {
    imageRole: "portrait",
    template: "portrait",
    resolution: "portrait",
    getEntities: (pack) => (pack.archetypes ? Object.values(pack.archetypes) : []),
  },
  npc: {
    imageRole: "portrait",
    template: "portrait",
    resolution: "portrait",
    getEntities: (pack) => (pack.npcs ? Object.values(pack.npcs) : []),
  },
  monster: {
    imageRole: "portrait",
    template: "portrait",
    resolution: "portrait",
    getEntities: (pack) => (pack.monsters ? Object.values(pack.monsters) : []),
  },
  location: {
    imageRole: "scene",
    template: "scene",
    resolution: "scene",
    getEntities: (pack) => (pack.locations ? Object.values(pack.locations) : []),
  },
  item: {
    imageRole: "icon",
    template: "item",
    resolution: "icon",
    getEntities: (pack) => (pack.items ? Object.values(pack.items) : []),
  },
  faction: {
    imageRole: "banner",
    template: "scene",
    resolution: "banner",
    getEntities: (pack) => (pack.factions ? Object.values(pack.factions) : []),
  },
};
```

**Default entityTypes** should change from `["archetype"]` to `["archetype", "npc", "monster", "location", "item", "faction"]`.

**For each entity in each type:**

1. Check cache (existing pattern)
2. Build prompt using `compileImagePrompt(config.template, { ... })`
3. Use `extractVisualDescription(entity.visualDescription || entity.description)` for DESCRIPTION
4. Use the appropriate resolution from config
5. Call `callPixelgen` with the right negative prompt
6. Save to world media
7. Call `ctx.onImageGenerated?.(...)`

**Location-specific:** For locations, also include `atmosphere` in the description if `visualDescription` is missing:

```typescript
const desc = entity.visualDescription || entity.atmosphere || entity.description;
```

**Faction-specific:** Factions use the `scene` template but with banner-style content (emblem descriptions).

- [ ] **Step 4: Update the world pack type cast**

The current type cast only includes archetypes. Expand to include all entity types:

```typescript
const pack = worldPack as {
  meta?: { aesthetic?: { visualStyle?: string; tone?: string } };
  archetypes?: Record<
    string,
    { id: string; name: string; description?: string; visualDescription?: string }
  >;
  npcs?: Record<
    string,
    { id: string; name: string; description?: string; visualDescription?: string }
  >;
  monsters?: Record<
    string,
    { id: string; name: string; description?: string; visualDescription?: string }
  >;
  locations?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      atmosphere?: string;
    }
  >;
  items?: Record<
    string,
    {
      id: string;
      name: string;
      description?: string;
      visualDescription?: string;
      type?: string;
      rarity?: string;
    }
  >;
  factions?: Record<
    string,
    { id: string; name: string; description?: string; visualDescription?: string }
  >;
};
```

- [ ] **Step 5: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 6: Build and test**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/tools && pnpm --filter @mythxengine/tools test`

- [ ] **Step 7: Commit**

```bash
git add packages/tools/src/imagegen/generate-world-images.ts packages/tools/src/imagegen/defaults.ts
git commit -m "feat(imagegen): generate images for all entity types in world packs"
```

---

### Task 3: Build Verification

- [ ] **Step 1: Full build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build`

- [ ] **Step 2: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 3: Run tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/tools test`
