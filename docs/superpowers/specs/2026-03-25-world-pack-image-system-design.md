# World Pack Image System Design

## Goal

Add a three-tier image generation system to mythxengine that associates pixel art images with world pack entities, maintains visual coherence via layered style prompts, and supports both pre-baked and runtime image generation at ~0.5s per image via the pixelgen microservice.

## Architecture

Three tiers of image generation, each with different storage and lifecycle:

| Tier       | What                           | When                           | Storage          | Reuse               |
| ---------- | ------------------------------ | ------------------------------ | ---------------- | ------------------- |
| Pre-baked  | Archetype portraits            | World creation                 | World pack media | All sessions        |
| Lazy-cache | NPC portraits, location scenes | First encounter in any session | World pack media | All future sessions |
| Runtime    | Combat scenes, dynamic moments | During gameplay                | Session media    | Single session      |

## Components

### 1. WorldMediaManager

New storage class in `@mythxengine/storage`, mirrors `FileMediaManager` but scoped to world packs. File-based (not SQLite) — images are binary blobs that belong on disk alongside the world pack data, consistent with `FileMediaManager` for sessions.

**Storage layout:**

```
data/worlds/<packId>/media/
  ├── manifest.json
  ├── archetype_warrior_abc123.png
  ├── npc_bartender_def456.png
  └── location_tavern_ghi789.png
```

**API** (same as `FileMediaManager`):

- `save(packId, entry, data)` — save image + update manifest
- `get(packId, mediaId)` — retrieve entry + path
- `list(packId)` — all entries
- `listByEntity(packId, entityType, entityId)` — filter by entity
- `delete(packId, mediaId)` — remove image + update manifest

**Serving route:** `/api/media/world/[packId]/[filename]`

- Reads from `data/worlds/<packId>/media/<filename>`
- Returns with `Cache-Control: public, max-age=31536000, immutable` (images are content-addressed by seed)
- Path traversal prevention (reject `..` in params)

### 2. Style Coherence — Layered Prompt Prefix

Every image prompt is built with a layered prefix:

1. **Base style** (always): `"16-bit pixel art, retro RPG style"`
2. **World aesthetic** (if available): from `worldPack.meta.aesthetic.visualStyle`
3. **Entity-specific**: built from entity name, description, role, etc.

Example final prompt:

```
16-bit pixel art, retro RPG style, dark gothic, muted purple palette, eerie lighting, portrait of Bartender Joe, grizzled human, tavern keeper, bust shot, detailed face, fantasy character
```

**Implementation:** Update `resolveStylePrefix()` in `packages/tools/src/imagegen/defaults.ts`:

- New signature: `resolveStylePrefix(style?: string, worldAesthetic?: string): string`
- Always starts with the base preset string (default "16-bit RPG" → `"16-bit pixel art, retro RPG style"`)
- Appends world aesthetic if provided
- Falls back to generic preset if no world aesthetic (standalone /image-gen page)

The base style preset `"16-bit RPG"` value changes from `"16-bit pixel art, retro RPG style, vibrant colors"` to `"16-bit pixel art, retro RPG style"` (remove "vibrant colors" — the world aesthetic controls the palette).

**Note:** The individual tool prompt builders (`buildPortraitPrompt`, `buildScenePrompt`, `buildItemPrompt`) also hardcode "vibrant colors" in their quality booster suffixes. These must be updated to remove it, keeping the world aesthetic as the sole source of palette/color guidance.

### 3. Lazy-Cache Gate in Shared Imagegen Tools

The three existing tools (`generate_scene_image`, `generate_portrait`, `generate_item_art`) gain a cache-check step. The check happens **in the tool handler** (not the Node imagegen handler), so cache hits return immediately without touching the event bus.

**Tool-level flow (cache check):**

1. Tool receives request with `sessionId` + optional `entityType`/`entityId`
2. Look up the session's `worldPackId`
3. Query `WorldMediaManager.listByEntity(worldPackId, entityType, entityId)` for matching role
4. **Cache hit:** Return result immediately with the cached URL. No `IMAGEGEN_REQUEST` event emitted. No pixelgen call. ~0ms.
5. **Cache miss:** Emit `IMAGEGEN_REQUEST` as today. The event payload includes `worldPackId`, `entityType`, `entityId` so the handler knows where to save.

**Handler-level flow (on cache miss):**
The Node imagegen handler (`apps/web/src/server/imagegen/handler.ts`) routes saves based on the payload:

- If `entityId` is present AND `worldPackId` is present → save to `WorldMediaManager(worldPackId)`. This is a lazy-cache image.
- Otherwise → save to `FileMediaManager(sessionId)`. This is a runtime image.

The handler does NOT update the world pack's entity `images` references — that's a separate concern. The `WorldMediaManager` manifest is the source of truth for cached images. Entity `images` fields on the world pack schema are not mutated at runtime (avoids SQLite write contention during gameplay).

**Exception — runtime images:** If no `entityId` is provided (custom prompt, combat scene, dynamic moment), skip the cache check entirely. Generate and save to session media. These are ephemeral.

**Concurrency:** Two sessions encountering the same NPC simultaneously may both cache-miss and both generate. This is acceptable — last-write-wins on the manifest, and the cost is one redundant 0.5s pixelgen call. No locking needed.

**Entity data lookup:** The existing tools read entity data from `session.generation.generatedContent` (the session's snapshot of the world). This stays the same — the tools don't need to load the world pack separately for entity data. They only need `WorldMediaManager` for the cache check and `worldPackId` for routing saves.

**ToolContext addition:** `WorldMediaManager` added to `ToolContext` interface:

```typescript
interface ToolContext {
  sessions: SessionManager;
  worldPacks: WorldPackManager;
  worldMedia: WorldMediaManager; // NEW
  eventBus: IEventBus;
  getRules: GetRulesFunction;
}
```

### 4. generate_world_images Tool

New shared tool for the pre-bake tier. Runs during world-gen phase after `assemble_world_pack`.

**Input:**

- `packId: string` — world pack ID
- `entityTypes?: string[]` — which entity types to generate (default: `["archetype"]`)

**Behavior:**

1. Load the world pack
2. Read `meta.aesthetic.visualStyle` for the world aesthetic layer
3. For each archetype (or specified entity type):
   - Check if image already exists in world pack media (idempotent)
   - Build prompt: base style + world aesthetic + entity description
   - Call pixelgen `/generate`
   - Save to `WorldMediaManager`
   - Update entity's `images.portrait` with the local URL
4. Save updated world pack with image references
5. Return summary: `{ generated: 4, cached: 1, failed: 0 }`

**Tool list:** Added to world-gen phase in `active-tools.ts`.

**Scaling:** For a typical world with 3-5 archetypes, this takes ~1.5-2.5s total. The tool could optionally accept other entity types (locations, key NPCs) but defaults to archetypes only to avoid bloat.

**Error handling:** If pixelgen is unavailable, individual image failures are logged but do not block world creation. The tool returns a summary with the `failed` count. Missing images will be lazy-generated on first encounter during gameplay.

### 5. World Aesthetic Flow

The world aesthetic already exists in `WorldMeta.aesthetic.visualStyle` and flows through world generation. No new fields needed.

**Where it's read:**

- `generate_world_images` reads it for pre-bake prompts
- `generate_portrait`, `generate_scene_image`, `generate_item_art` read it for lazy-cache and runtime prompts
- The `/image-gen` standalone page does NOT use it (no world context)

**How tools access it:**

- Tools already look up the session → session has `worldPackId` → load world pack → read `meta.aesthetic.visualStyle`
- Pass to `resolveStylePrefix(style, worldAesthetic)` when building prompts

## Data Flow

### Pre-bake (world creation)

```
assemble_world_pack → agent calls generate_world_images
  → for each archetype:
    → resolveStylePrefix("16-bit RPG", aesthetic.visualStyle)
    → pixelgen /generate (~0.5s)
    → WorldMediaManager.save(packId, entry, buffer)
    → update archetype.images.portrait
  → save world pack
```

### Lazy-cache (first encounter)

```
agent calls generate_portrait(npcId: "bartender")
  → WorldMediaManager.listByEntity(packId, "npc", "bartender") → miss
  → resolveStylePrefix("16-bit RPG", aesthetic.visualStyle)
  → build entity prompt from NPC data
  → pixelgen /generate (~0.5s)
  → WorldMediaManager.save(packId, entry, buffer)
  → update npc.images.portrait in world pack
  → return /api/media/world/<packId>/<filename>
```

### Lazy-cache (subsequent sessions)

```
agent calls generate_portrait(npcId: "bartender")
  → WorldMediaManager.listByEntity(packId, "npc", "bartender") → hit!
  → return /api/media/world/<packId>/<filename> immediately (~0ms)
```

### Runtime (combat scene)

```
agent calls generate_scene_image(prompt: "fierce battle in the tavern")
  → no entityId → skip cache check
  → resolveStylePrefix("16-bit RPG", aesthetic.visualStyle)
  → pixelgen /generate (~0.5s)
  → FileMediaManager.save(sessionId, entry, buffer)  (session media)
  → return /api/media/<sessionId>/<filename>
```

## Files to Create/Modify

### New files

- `packages/storage/src/managers/world-media-manager.ts` — WorldMediaManager class
- `packages/tools/src/imagegen/generate-world-images.ts` — pre-bake tool
- `apps/web/src/app/api/media/world/[packId]/[filename]/route.ts` — serving route

### Modified files

- `packages/storage/src/index.ts` — export WorldMediaManager
- `packages/tools/src/imagegen/defaults.ts` — update resolveStylePrefix signature, update 16-bit RPG preset
- `packages/tools/src/imagegen/generate-scene-image.ts` — add cache check + world aesthetic
- `packages/tools/src/imagegen/generate-portrait.ts` — add cache check + world aesthetic
- `packages/tools/src/imagegen/generate-item-art.ts` — add cache check + world aesthetic
- `packages/tools/src/index.ts` — export new tool
- `packages/types/src/tools/shared.ts` — add worldMedia to ToolContext interface
- `apps/web/src/lib/active-tools.ts` — add generate_world_images to world-gen phase
- `apps/web/src/lib/sqlite-tool-context.ts` — wire WorldMediaManager into ToolContext
- `apps/web/src/server/imagegen/handler.ts` — route saves to WorldMediaManager vs FileMediaManager based on payload

## Not In Scope

- Batch generation of all entities during world creation (YAGNI — lazy-cache handles it)
- Image gallery/browser UI (future feature)
- img2img or style transfer between images
- CDN or external image hosting
- Image regeneration UI (use /image-gen page manually)

## Tech Stack

- pixelgen microservice (HTTP API, ~0.5s/image)
- FileMediaManager pattern (manifest.json + files on disk)
- Existing shared tool architecture (defineSharedTool, ToolContext)
- Next.js API routes for serving
