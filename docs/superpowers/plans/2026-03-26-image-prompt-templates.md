# Image Prompt Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace hardcoded comma-dump image prompts with per-type SDXL-optimized templates, inject world aesthetic data, add per-type negative prompts, and enable Langfuse monitoring.

**Architecture:** Markdown template files in `packages/tools/src/imagegen/templates/` compiled with `{{VARIABLE}}` substitution. Templates loaded once and cached. Per-type negatives replace the single shared negative. Optional `onImageGenerated` callback on ToolContext for Langfuse tracing.

**Tech Stack:** TypeScript, markdown templates, SDXL prompt engineering

**Spec:** `docs/superpowers/specs/2026-03-26-image-prompt-templates-design.md`

---

## File Structure

### New Files

| File                                                         | Responsibility                         |
| ------------------------------------------------------------ | -------------------------------------- |
| `packages/tools/src/imagegen/templates/portrait.md`          | Portrait prompt template               |
| `packages/tools/src/imagegen/templates/scene.md`             | Scene prompt template                  |
| `packages/tools/src/imagegen/templates/item.md`              | Item prompt template                   |
| `packages/tools/src/imagegen/templates/negative-portrait.md` | Portrait negative prompt               |
| `packages/tools/src/imagegen/templates/negative-scene.md`    | Scene negative prompt                  |
| `packages/tools/src/imagegen/templates/negative-item.md`     | Item negative prompt                   |
| `packages/tools/src/imagegen/prompt-loader.ts`               | Template loading, compilation, caching |

### Modified Files

| File                                                   | Changes                                                                                                     |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `packages/tools/src/imagegen/defaults.ts`              | Remove `DEFAULT_NEGATIVE_PROMPT`, keep style presets and resolution presets                                 |
| `packages/tools/src/imagegen/generate-portrait.ts`     | Replace `buildPortraitPrompt` with template loader, load tone from aesthetic                                |
| `packages/tools/src/imagegen/generate-scene-image.ts`  | Replace `buildScenePrompt` with template loader, load tone from aesthetic                                   |
| `packages/tools/src/imagegen/generate-item-art.ts`     | Replace `buildItemPrompt` with template loader, load tone from aesthetic                                    |
| `packages/tools/src/imagegen/generate-world-images.ts` | Replace `buildArchetypePortraitPrompt` with template loader, use shared `callPixelgen` from pixelgen-client |
| `packages/tools/src/imagegen/pixelgen-client.ts`       | Remove `DEFAULT_NEGATIVE_PROMPT` import (negatives now passed explicitly)                                   |
| `packages/types/src/tools/shared.ts`                   | Add optional `onImageGenerated` callback to ToolContext                                                     |

---

### Task 1: Create Template Files

**Files:**

- Create: `packages/tools/src/imagegen/templates/portrait.md`
- Create: `packages/tools/src/imagegen/templates/scene.md`
- Create: `packages/tools/src/imagegen/templates/item.md`
- Create: `packages/tools/src/imagegen/templates/negative-portrait.md`
- Create: `packages/tools/src/imagegen/templates/negative-scene.md`
- Create: `packages/tools/src/imagegen/templates/negative-item.md`

- [ ] **Step 1: Create portrait template**

Create `packages/tools/src/imagegen/templates/portrait.md`:

```
{{STYLE_PREFIX}}, character portrait, {{SUBJECT}}, {{DESCRIPTION}}, bust shot, head and shoulders, detailed face, expressive eyes, dramatic directional lighting, {{TONE_KEYWORDS}}, sharp pixels, clean edges
```

- [ ] **Step 2: Create scene template**

Create `packages/tools/src/imagegen/templates/scene.md`:

```
{{STYLE_PREFIX}}, wide establishing shot, {{SUBJECT}}, {{DESCRIPTION}}, environmental depth, atmospheric perspective, {{TONE_KEYWORDS}}, detailed environment, sharp pixels
```

- [ ] **Step 3: Create item template**

Create `packages/tools/src/imagegen/templates/item.md`:

```
{{STYLE_PREFIX}}, item icon, {{SUBJECT}}, {{DESCRIPTION}}, centered composition, floating, dark background, rim lighting, {{RARITY_EFFECT}}, sharp pixels, clean edges
```

- [ ] **Step 4: Create per-type negative prompts**

Create `packages/tools/src/imagegen/templates/negative-portrait.md`:

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, multiple characters, full body, background clutter, busy background
```

Create `packages/tools/src/imagegen/templates/negative-scene.md`:

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, close-up, character focus, text overlay, UI elements
```

Create `packages/tools/src/imagegen/templates/negative-item.md`:

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, character, hand holding, busy background, cropped
```

- [ ] **Step 5: Commit**

```bash
git add packages/tools/src/imagegen/templates/
git commit -m "feat(imagegen): add SDXL-optimized per-type prompt templates"
```

---

### Task 2: Prompt Loader

**Files:**

- Create: `packages/tools/src/imagegen/prompt-loader.ts`

- [ ] **Step 1: Create the prompt loader**

Create `packages/tools/src/imagegen/prompt-loader.ts`:

```typescript
/**
 * Image Prompt Template Loader
 *
 * Loads markdown templates from ./templates/, compiles {{VARIABLE}} placeholders,
 * and caches results. Templates follow SDXL prompt best practices:
 * medium/style → subject type → subject → composition → mood → quality.
 */

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = resolve(__dirname, "templates");

export type ImageType = "portrait" | "scene" | "item";

// ─── Template Cache ─────────────────────────────────────────────────────────

const templateCache = new Map<string, string>();

function loadTemplate(filename: string): string {
  const cached = templateCache.get(filename);
  if (cached) return cached;

  const content = readFileSync(resolve(TEMPLATES_DIR, filename), "utf-8").trim();
  templateCache.set(filename, content);
  return content;
}

// ─── Public API ─────────────────────────────────────────────────────────────

export interface ImagePromptVariables {
  /** Style prefix (from resolveStylePrefix) */
  STYLE_PREFIX: string;
  /** Entity name */
  SUBJECT: string;
  /** Visual description (first sentence of entity description) */
  DESCRIPTION?: string;
  /** World aesthetic tone keywords */
  TONE_KEYWORDS?: string;
  /** Item rarity glow effect (items only) */
  RARITY_EFFECT?: string;
}

/**
 * Compile an image prompt from a template and variables.
 * Handles empty variables by removing them and cleaning up dangling commas.
 */
export function compileImagePrompt(type: ImageType, variables: ImagePromptVariables): string {
  const template = loadTemplate(`${type}.md`);
  return compileAndClean(template, variables);
}

/**
 * Load the negative prompt for an image type.
 */
export function getImageNegativePrompt(type: ImageType): string {
  return loadTemplate(`negative-${type}.md`);
}

/**
 * Extract the first visual sentence from a description.
 * Strips narrative fluff, keeps concrete visual details.
 */
export function extractVisualDescription(description?: string): string {
  if (!description) return "";
  const firstSentence = description.split(/[.!?]/)[0].trim();
  return firstSentence || "";
}

// ─── Internal ───────────────────────────────────────────────────────────────

function compileAndClean(template: string, variables: Record<string, string | undefined>): string {
  let result = template;

  // Replace all {{VARIABLE}} placeholders
  for (const [key, value] of Object.entries(variables)) {
    result = result.replace(new RegExp(`\\{\\{${key}\\}\\}`, "g"), value?.trim() || "");
  }

  // Remove any remaining unreplaced variables
  result = result.replace(/\{\{[A-Z_]+\}\}/g, "");

  // Clean up dangling commas and whitespace
  result = result
    .replace(/,\s*,/g, ",") // double commas
    .replace(/,\s*$/g, "") // trailing comma
    .replace(/^\s*,/g, "") // leading comma
    .replace(/\s{2,}/g, " ") // multiple spaces
    .trim();

  return result;
}
```

- [ ] **Step 2: Verify build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/tools`

Note: The templates directory needs to be copied to dist/ during build. Check if tsup or tsc copies non-ts files. If not, the build config may need adjustment — see the `@mythxengine/prompts` package's `tsup.config.ts` for how it handles `raw/` markdown files (it copies them in a postbuild script).

- [ ] **Step 3: Commit**

```bash
git add packages/tools/src/imagegen/prompt-loader.ts
git commit -m "feat(imagegen): add prompt template loader with caching and variable compilation"
```

---

### Task 3: Update ToolContext with onImageGenerated Callback

**Files:**

- Modify: `packages/types/src/tools/shared.ts`

- [ ] **Step 1: Add callback to ToolContext**

In `packages/types/src/tools/shared.ts`, add to the `ToolContext` interface before the closing `}`:

```typescript
  /** Optional callback for image generation tracing (Langfuse, logging, etc.) */
  onImageGenerated?: (meta: {
    type: "portrait" | "scene" | "item";
    prompt: string;
    negativePrompt: string;
    entityId?: string;
    generationTimeMs?: number;
    seed?: number;
  }) => void;
```

- [ ] **Step 2: Build types**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/types`

- [ ] **Step 3: Commit**

```bash
git add packages/types/src/tools/shared.ts
git commit -m "feat(types): add onImageGenerated callback to ToolContext for Langfuse tracing"
```

---

### Task 4: Refactor generate-portrait.ts

**Files:**

- Modify: `packages/tools/src/imagegen/generate-portrait.ts`

- [ ] **Step 1: Replace buildPortraitPrompt with template loader**

Replace the imports and remove `buildPortraitPrompt` function. The handler should:

1. Import `compileImagePrompt`, `getImageNegativePrompt`, `extractVisualDescription` from `./prompt-loader.js`
2. Import `resolveStylePrefix` from `./defaults.js` (keep this)
3. Load world aesthetic — now load BOTH `visualStyle` AND `tone`:

```typescript
let worldAesthetic: { visualStyle?: string; tone?: string } = {};
if (worldPackId) {
  const worldPack = await ctx.worldPacks.get(worldPackId);
  const meta = (
    worldPack as { meta?: { aesthetic?: { visualStyle?: string; tone?: string } } } | null
  )?.meta;
  worldAesthetic = meta?.aesthetic ?? {};
}
```

4. Build prompt via template:

```typescript
const stylePrefix = resolveStylePrefix(input.style, worldAesthetic.visualStyle);
imagePrompt = compileImagePrompt("portrait", {
  STYLE_PREFIX: stylePrefix,
  SUBJECT: npc.name,
  DESCRIPTION: extractVisualDescription(npc.description),
  TONE_KEYWORDS: worldAesthetic.tone,
});
```

5. Pass per-type negative to `generateAndSave`:

```typescript
const negativePrompt = getImageNegativePrompt("portrait");
const result = await generateAndSave(
  {
    prompt: imagePrompt,
    negativePrompt,
    width: RESOLUTION_PRESETS.portrait.width,
    ...
  },
  ...
);
```

6. Call tracing callback after generation:

```typescript
ctx.onImageGenerated?.({
  type: "portrait",
  prompt: imagePrompt,
  negativePrompt,
  entityId,
  generationTimeMs: result.generationTimeMs,
  seed: result.seed,
});
```

- [ ] **Step 2: Commit**

```bash
git add packages/tools/src/imagegen/generate-portrait.ts
git commit -m "refactor(imagegen): portrait tool uses SDXL-optimized template"
```

---

### Task 5: Refactor generate-scene-image.ts

**Files:**

- Modify: `packages/tools/src/imagegen/generate-scene-image.ts`

Same pattern as Task 4 but for scenes:

- [ ] **Step 1: Replace buildScenePrompt with template loader**

1. Remove `buildScenePrompt` function
2. Load both `visualStyle` and `tone` from world aesthetic
3. Use `compileImagePrompt("scene", { ... })` with location data
4. Use `getImageNegativePrompt("scene")` for negative
5. Call `ctx.onImageGenerated?.({ type: "scene", ... })`

Key difference from portrait: scene subject is location name, description includes atmosphere and features.

```typescript
imagePrompt = compileImagePrompt("scene", {
  STYLE_PREFIX: stylePrefix,
  SUBJECT: location.name,
  DESCRIPTION: [
    extractVisualDescription(location.description),
    location.atmosphere ? `${location.atmosphere} atmosphere` : "",
    location.features?.slice(0, 3).join(", ") || "",
  ]
    .filter(Boolean)
    .join(", "),
  TONE_KEYWORDS: worldAesthetic.tone,
});
```

- [ ] **Step 2: Commit**

```bash
git add packages/tools/src/imagegen/generate-scene-image.ts
git commit -m "refactor(imagegen): scene tool uses SDXL-optimized template"
```

---

### Task 6: Refactor generate-item-art.ts

**Files:**

- Modify: `packages/tools/src/imagegen/generate-item-art.ts`

Same pattern but for items:

- [ ] **Step 1: Replace buildItemPrompt with template loader**

1. Remove `buildItemPrompt` function
2. Keep `RARITY_EFFECTS` mapping (still needed for `{{RARITY_EFFECT}}`)
3. Use `compileImagePrompt("item", { ..., RARITY_EFFECT })`
4. Use `getImageNegativePrompt("item")` for negative
5. Call `ctx.onImageGenerated?.({ type: "item", ... })`

```typescript
imagePrompt = compileImagePrompt("item", {
  STYLE_PREFIX: stylePrefix,
  SUBJECT: item.name,
  DESCRIPTION: [item.type ?? input.itemType, extractVisualDescription(item.description)]
    .filter(Boolean)
    .join(", "),
  TONE_KEYWORDS: worldAesthetic.tone,
  RARITY_EFFECT: RARITY_EFFECTS[item.rarity ?? input.rarity ?? ""] || "",
});
```

- [ ] **Step 2: Commit**

```bash
git add packages/tools/src/imagegen/generate-item-art.ts
git commit -m "refactor(imagegen): item tool uses SDXL-optimized template"
```

---

### Task 7: Refactor generate-world-images.ts

**Files:**

- Modify: `packages/tools/src/imagegen/generate-world-images.ts`

- [ ] **Step 1: Replace buildArchetypePortraitPrompt with template loader**

1. Remove `buildArchetypePortraitPrompt` function
2. Remove the local `callPixelgen` function — use the shared one from `pixelgen-client.ts`
3. Remove `DEFAULT_NEGATIVE_PROMPT` import
4. Load tone from world aesthetic (currently only loads `visualStyle`)
5. Use `compileImagePrompt("portrait", { ... })` for each archetype
6. Use `getImageNegativePrompt("portrait")` and pass to `callPixelgen`

The key change: this file has its own copy of `callPixelgen` — replace it with the shared import from `./pixelgen-client.js`.

- [ ] **Step 2: Commit**

```bash
git add packages/tools/src/imagegen/generate-world-images.ts
git commit -m "refactor(imagegen): world images use shared template + shared pixelgen client"
```

---

### Task 8: Clean Up defaults.ts and pixelgen-client.ts

**Files:**

- Modify: `packages/tools/src/imagegen/defaults.ts`
- Modify: `packages/tools/src/imagegen/pixelgen-client.ts`

- [ ] **Step 1: Remove DEFAULT_NEGATIVE_PROMPT from defaults.ts**

Delete the `DEFAULT_NEGATIVE_PROMPT` export. Keep `STYLE_PRESETS`, `DEFAULT_STYLE`, `RESOLUTION_PRESETS`, and `resolveStylePrefix`.

- [ ] **Step 2: Update pixelgen-client.ts**

Remove the `DEFAULT_NEGATIVE_PROMPT` import. The `callPixelgen` function should require `negativePrompt` explicitly (no default fallback):

Change line 46 from:

```typescript
negative_prompt: params.negativePrompt || DEFAULT_NEGATIVE_PROMPT,
```

to:

```typescript
negative_prompt: params.negativePrompt || "",
```

This ensures callers always pass an explicit negative prompt from the template system.

- [ ] **Step 3: Verify full build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/tools`

- [ ] **Step 4: Commit**

```bash
git add packages/tools/src/imagegen/defaults.ts packages/tools/src/imagegen/pixelgen-client.ts
git commit -m "refactor(imagegen): remove shared DEFAULT_NEGATIVE_PROMPT, require explicit negatives"
```

---

### Task 9: Ensure Templates Are Included in Build Output

**Files:**

- Modify: `packages/tools/tsup.config.ts` or `package.json` (build script)

- [ ] **Step 1: Check current build setup**

Read `packages/tools/tsup.config.ts` (or `package.json` build script) to see how the package is built. Templates are `.md` files — tsup won't copy them by default.

Look at how `@mythxengine/prompts` handles its `raw/` directory — it has a postbuild copy step.

- [ ] **Step 2: Add template copy to build**

Add a postbuild step that copies `src/imagegen/templates/*.md` to `dist/imagegen/templates/`. This can be:

- A simple `cp -r` in the build script
- Or a tsup `onSuccess` hook

- [ ] **Step 3: Verify templates exist in dist/ after build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/tools && ls packages/tools/dist/imagegen/templates/`

Expected: All 6 `.md` files present.

- [ ] **Step 4: Commit**

```bash
git add packages/tools/
git commit -m "build(tools): copy image prompt templates to dist"
```

---

### Task 10: Build Verification + Type Check

- [ ] **Step 1: Full build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build`

- [ ] **Step 2: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 3: Run tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm --filter @mythxengine/tools test && pnpm --filter @mythxengine/storage test`

- [ ] **Step 4: Final commit if fixes needed**

```bash
git commit -m "fix: resolve build/type issues from image prompt template migration"
```
