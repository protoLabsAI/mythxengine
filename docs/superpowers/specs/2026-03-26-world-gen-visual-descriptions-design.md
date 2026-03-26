# First-Class Image Generation in World Generation

## Problem

Every entity type (archetype, NPC, location, monster, item, faction) has `visualDescription` and `images` fields in the schema, but they're all empty after world generation. Generation prompts don't ask for visual descriptions, parsers don't extract them, and `generate_world_images` only handles archetype portraits. This means the game has no visuals at launch except (bad) archetype portraits built from gameplay descriptions.

## Solution

Three-layer integration across the world generation pipeline:

1. **Generation prompts** ask the LLM for a `visualDescription` for each entity
2. **Parsers** extract visual descriptions into the schema field
3. **`generate_world_images`** pre-bakes images for ALL entity types at world creation

## Decisions

- **Pre-bake all entities** — ~15-20s extra at world creation (negligible vs 1-2min LLM generation). Player gets a fully visual world pack from the start.
- **One image role per entity type** — portrait (archetype, NPC, monster), scene (location), icon (item), banner (faction)
- **`visualDescription` format** — one-sentence natural language (~20-40 words) the LLM is good at producing. `extractVisualDescription()` handles conversion to SDXL keywords.
- **Pipeline integration (Approach 1)** — visual descriptions generated alongside entities in the same LLM call. Stored permanently in world pack.

## Architecture

### Layer 1: Generation Prompts

Each `generate-[type].ts` file's system/user prompt gets an additional instruction. Example for NPCs:

```
For each NPC, include a <visual_description> tag with a single sentence describing their physical appearance — what you'd see from the shoulders up. Focus on face, expression, clothing, distinguishing features. This is used for portrait generation.

Example: <visual_description>A gaunt woman with cropped silver hair, hollow cheeks, and a threadbare military coat with a captain's insignia she refuses to remove</visual_description>
```

**Per entity type guidance:**

| Entity    | Visual Prompt Guidance                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------------------------ |
| Archetype | "Physical appearance of a typical member of this class — build, clothing, equipment, distinguishing visual traits" |
| NPC       | "Shoulders-up appearance — face, expression, clothing, distinguishing features"                                    |
| Location  | "What the place looks like — architecture, lighting, key visual features, atmosphere"                              |
| Monster   | "Physical appearance — size, shape, coloring, distinguishing features, threat display"                             |
| Item      | "Physical object appearance — shape, material, color, size, distinguishing markings"                               |
| Faction   | "Visual identity — banner/emblem description, colors, symbols, dress code"                                         |

### Layer 2: Parser Updates

Each parser in `packages/tools/src/generation/parsers/` gets:

1. New regex/extraction for `<visual_description>` tag
2. Maps extracted text to entity's `visualDescription` field
3. Fallback: if `<visual_description>` tag is missing, extract first sentence of `<description>` as a visual approximation

**Files to modify:**

- `archetype-parser.ts`
- `npc-parser.ts`
- `location-parser.ts`
- `monster-parser.ts`
- `item-parser.ts`
- `faction-parser.ts` (if exists, otherwise the faction generation handler)

### Layer 3: Image Generation Expansion

Expand `generate_world_images` to handle all 6 entity types with appropriate image roles and resolutions.

**Image generation config:**

| Entity    | Image Role | Resolution      | Template    | Source Field                      |
| --------- | ---------- | --------------- | ----------- | --------------------------------- |
| Archetype | portrait   | 768x768         | portrait.md | visualDescription or description  |
| NPC       | portrait   | 768x768         | portrait.md | visualDescription or description  |
| Monster   | portrait   | 768x768         | portrait.md | visualDescription or description  |
| Location  | scene      | 1024x768        | scene.md    | visualDescription or atmosphere   |
| Item      | icon       | 768x768         | item.md     | visualDescription or description  |
| Faction   | banner     | 1024x576 (wide) | scene.md    | visualDescription (emblem/colors) |

**Generation order:** archetypes → NPCs → monsters → locations → items → factions (characters first since they appear in character select)

**World pack access:** `generate_world_images` already receives the full world pack. Each entity type is accessed via `pack.[type]` (Record of entities keyed by ID).

**Cache check:** Before generating, check if image already exists in world media (same pattern as current archetype code). This makes the tool idempotent — safe to re-run.

**Error handling:** Individual failures logged and skipped. Tool returns `{ generated, cached, failed, details[] }` per entity (existing pattern).

### Resolution Changes

Add `banner` preset to `RESOLUTION_PRESETS` in `defaults.ts`:

```typescript
banner: { width: 1024, height: 576 },
```

(This is the same as the existing `wide` preset — alias for clarity.)

### Fallback Chain for visualDescription

When building the image prompt, the source field resolution is:

```
visualDescription → description (first sentence) → entity name only
```

This ensures images can always be generated even for entities without visual descriptions (e.g., imported or hand-edited world packs).

## Entity Access in World Pack

The world pack structure (from `assemble_world_pack` output):

```typescript
{
  meta: { name, tagline, aesthetic: { visualStyle, tone, themes } },
  archetypes: Record<string, WorldArchetype>,
  npcs: Record<string, WorldNPC>,
  locations: Record<string, WorldLocation>,
  monsters: Record<string, WorldMonster>,
  items: Record<string, WorldItem>,
  factions: Record<string, WorldFaction>,
  // ... other fields
}
```

Each entity has `id`, `name`, `description`, and (after this change) `visualDescription`.

## Migration

**No backwards compatibility needed** — user confirmed data can be nuked. Existing world packs can be regenerated.

However, the fallback chain (visualDescription → description → name) means old world packs without visualDescription fields will still get images — just lower quality ones derived from narrative descriptions.

## Non-Goals

- Multiple image roles per entity (future: monster tokens, item fullBody, etc.)
- World pack cover/banner image
- Dynamic NPC portrait regeneration based on relationship changes
- Animated sprites or tile assets

## Dependencies

- Existing: `generate_world_images`, `compileImagePrompt`, `getImageNegativePrompt`, world pack schema
- Modified: 6 generation prompt files, 6 parser files, `generate-world-images.ts`, `defaults.ts`
- New: nothing — all infrastructure exists, just needs wiring
