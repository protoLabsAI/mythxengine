# Image Prompt Template System

## Problem

All three image generation tools (portrait, scene, item) use nearly identical comma-dump prompt structures with hardcoded "fantasy character"/"fantasy RPG" quality boosters. Portraits and scenes are visually indistinguishable because they lack type-specific composition directives. World aesthetic data (`tone`, `themes`, `inspirations`) is mostly ignored. Prompts are hardcoded in TypeScript — no way to tweak or monitor without redeploying.

## Solution

Per-type markdown prompt templates with SDXL-optimized structure, world aesthetic injection, per-type negative prompts, and Langfuse monitoring via an optional callback on ToolContext.

## SDXL Prompt Best Practices

SDXL responds best to structured keyword prompts with clear hierarchy:

1. **Medium/style first** — `16-bit pixel art, retro RPG style`
2. **Subject type** — `character portrait` vs `wide environment shot` vs `item icon`
3. **Subject description** — the actual content (name, visual details)
4. **Composition** — framing, camera angle, focus area
5. **Mood/atmosphere** — derived from world tone
6. **Quality tags** — `sharp pixels`, `clean edges`, `detailed`

**Avoid:** long sentences, redundant keywords, abstract concepts ("hope"), medium-mismatched terms ("fantasy" in a post-apocalyptic world).

## Architecture

### Templates

Six markdown template files in `packages/tools/src/imagegen/templates/`:

**`portrait.md`** — character portraits

```
{{STYLE_PREFIX}}, character portrait, {{SUBJECT}}, {{DESCRIPTION}}, bust shot, head and shoulders, detailed face, expressive eyes, dramatic directional lighting, {{TONE_KEYWORDS}}, sharp pixels, clean edges
```

**`scene.md`** — location/environment scenes

```
{{STYLE_PREFIX}}, wide establishing shot, {{SUBJECT}}, {{DESCRIPTION}}, environmental depth, atmospheric perspective, {{TONE_KEYWORDS}}, detailed environment, sharp pixels
```

**`item.md`** — item icons

```
{{STYLE_PREFIX}}, item icon, {{SUBJECT}}, {{DESCRIPTION}}, centered composition, floating, dark background, rim lighting, {{RARITY_EFFECT}}, sharp pixels, clean edges
```

**`negative-portrait.md`** — portrait-specific negative prompt

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, multiple characters, full body, background clutter, busy background
```

**`negative-scene.md`** — scene-specific negative prompt

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, close-up, character focus, text overlay, UI elements
```

**`negative-item.md`** — item-specific negative prompt

```
blurry, smooth, photorealistic, 3d render, anti-aliased, gradient, noise, grain, watermark, text, signature, low quality, character, hand holding, busy background, cropped
```

### Variable Resolution

| Variable            | Source                                                     | Example                                                                 |
| ------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------- |
| `{{STYLE_PREFIX}}`  | `resolveStylePrefix(style, worldAesthetic.visualStyle)`    | `16-bit pixel art, post-apocalyptic ruins, muted earth tones`           |
| `{{SUBJECT}}`       | Entity name                                                | `The Scrap Hauler`                                                      |
| `{{DESCRIPTION}}`   | First sentence of entity description (visual details only) | `massive figure wrapped in stitched-together tarps and rubber sheeting` |
| `{{TONE_KEYWORDS}}` | `worldAesthetic.tone` (passed through)                     | `gritty, desperate, survival`                                           |
| `{{RARITY_EFFECT}}` | Rarity-to-glow mapping (items only)                        | `blue magical aura`                                                     |

Empty variables compile to empty string — no dangling commas (handled by post-compile cleanup).

### Template Loading

New `packages/tools/src/imagegen/prompt-loader.ts`:

- `loadImageTemplate(type: "portrait" | "scene" | "item")` — reads template from local file
- `loadImageNegative(type: "portrait" | "scene" | "item")` — reads negative template
- `compileImagePrompt(type, variables)` — loads template + compiles variables + cleans up
- Templates cached in memory after first load (same pattern as existing prompt loader)

### Per-Type Composition Summary

| Type     | Framing                        | Focus                     | Lighting              | Negative Additions                            |
| -------- | ------------------------------ | ------------------------- | --------------------- | --------------------------------------------- |
| Portrait | bust shot, head and shoulders  | face, expression, eyes    | dramatic directional  | multiple chars, full body, background clutter |
| Scene    | wide establishing shot         | environment, depth, scale | atmospheric, ambient  | close-up, character focus, text overlay       |
| Item     | centered, floating, icon-style | object detail, silhouette | rim lighting, dark bg | character, hand holding, busy background      |

### Tool Handler Changes

Each tool handler (`generate-portrait.ts`, `generate-scene-image.ts`, `generate-item-art.ts`) becomes a thin wrapper:

1. Resolve entity data (NPC/location/item lookup)
2. Extract visual description (first sentence of description)
3. Load world aesthetic (visualStyle + tone)
4. Call `compileImagePrompt(type, { STYLE_PREFIX, SUBJECT, DESCRIPTION, TONE_KEYWORDS })`
5. Call `loadImageNegative(type)`
6. Pass compiled prompt + negative to `generateAndSave`
7. Call `ctx.onImageGenerated?.(meta)` for Langfuse tracing

The existing `buildPortraitPrompt`, `buildScenePrompt`, `buildItemPrompt` inline functions are removed.

### Langfuse Monitoring

**Optional callback on ToolContext** (`packages/types`):

```typescript
onImageGenerated?: (meta: {
  type: "portrait" | "scene" | "item";
  prompt: string;
  negativePrompt: string;
  entityId?: string;
  generationTimeMs?: number;
  seed?: number;
}) => void;
```

The web app's `createSqliteToolContext` wires this to Langfuse tracing. Transport-agnostic — MCP server can ignore it or wire to its own tracing.

### Langfuse Hot-Swap Override

The web app's tool adapter can check Langfuse for prompt overrides before compiling:

1. Try `langfuse.getPrompt("RPG MCP Image Portrait")`
2. If found, use Langfuse version instead of local template
3. If not found (or Langfuse unavailable), fall back to local template

This is the same hybrid pattern used by existing game prompts.

**Langfuse prompt names:**

- `RPG MCP Image Portrait`
- `RPG MCP Image Scene`
- `RPG MCP Image Item`
- `RPG MCP Image Negative Portrait`
- `RPG MCP Image Negative Scene`
- `RPG MCP Image Negative Item`

## Migration

- No breaking changes — tools still accept `prompt` as custom override input
- Existing cached images unaffected (cache key is entity type + ID + role)
- World packs without aesthetic data still work (empty TONE_KEYWORDS, default STYLE_PREFIX)
- `DEFAULT_NEGATIVE_PROMPT` in defaults.ts is removed (replaced by per-type negatives)

## Non-Goals

- LLM rewrite step (can add later if templates aren't enough)
- Using `themes` or `inspirations` in image prompts (too abstract / copyright-adjacent)
- Changing the pixelgen API interface
- Changing image resolution presets
- Changing cache behavior

## Dependencies

- Existing: `packages/tools/src/imagegen/`, `packages/types` (ToolContext), `resolveStylePrefix`
- New: template files, prompt-loader, onImageGenerated callback
