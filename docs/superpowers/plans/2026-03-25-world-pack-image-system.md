# World Pack Image System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add three-tier image generation (pre-baked, lazy-cached, runtime) that associates pixel art images with world pack entities using layered style prompts for visual coherence.

**Architecture:** WorldMediaManager stores images on disk at `data/worlds/<packId>/media/`. Shared imagegen tools check the cache before generating. The Node-side handler routes saves to world or session media based on the presence of entityId+worldPackId in the payload. A new `generate_world_images` tool pre-bakes archetype portraits during world creation.

**Tech Stack:** TypeScript, @mythxengine/storage (FileMediaManager pattern), @mythxengine/tools (defineSharedTool), Next.js API routes, pixelgen HTTP API

**Spec:** `docs/superpowers/specs/2026-03-25-world-pack-image-system-design.md`

---

### Task 1: WorldMediaManager

Create the storage class that manages world pack images on disk.

**Files:**

- Create: `packages/storage/src/managers/world-media-manager.ts`
- Modify: `packages/storage/src/index.ts`
- Test: `packages/storage/src/__tests__/world-media-manager.test.ts`

- [ ] **Step 1: Write test for WorldMediaManager**

```typescript
// packages/storage/src/__tests__/world-media-manager.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { WorldMediaManager } from "../managers/world-media-manager.js";
import { mkdirSync, rmSync, existsSync, readFileSync } from "fs";
import { join } from "path";

const TEST_DIR = join(process.cwd(), "data", "test-world-media");

describe("WorldMediaManager", () => {
  let manager: WorldMediaManager;

  beforeEach(() => {
    mkdirSync(TEST_DIR, { recursive: true });
    manager = new WorldMediaManager(TEST_DIR);
  });

  afterEach(() => {
    rmSync(TEST_DIR, { recursive: true, force: true });
  });

  it("saves and retrieves an image", async () => {
    const entry = {
      id: "img-1",
      filename: "test.png",
      mimeType: "image/png",
      entityType: "npc" as const,
      entityId: "bartender",
      role: "portrait",
      sizeBytes: 4,
      createdAt: new Date().toISOString(),
    };
    const data = Buffer.from("test");

    await manager.save("pack-1", entry, data);

    const result = await manager.get("pack-1", "img-1");
    expect(result).not.toBeNull();
    expect(result!.entry.id).toBe("img-1");
    expect(existsSync(result!.path)).toBe(true);
    expect(readFileSync(result!.path).toString()).toBe("test");
  });

  it("lists entries by entity", async () => {
    const entry1 = {
      id: "img-1",
      filename: "npc1.png",
      mimeType: "image/png",
      entityType: "npc" as const,
      entityId: "bartender",
      role: "portrait",
      createdAt: new Date().toISOString(),
    };
    const entry2 = {
      id: "img-2",
      filename: "npc2.png",
      mimeType: "image/png",
      entityType: "npc" as const,
      entityId: "blacksmith",
      role: "portrait",
      createdAt: new Date().toISOString(),
    };
    await manager.save("pack-1", entry1, Buffer.from("a"));
    await manager.save("pack-1", entry2, Buffer.from("b"));

    const results = await manager.listByEntity("pack-1", "npc", "bartender");
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe("img-1");
  });

  it("returns empty array for missing pack", async () => {
    const results = await manager.list("nonexistent");
    expect(results).toEqual([]);
  });

  it("deletes an entry", async () => {
    const entry = {
      id: "img-1",
      filename: "test.png",
      mimeType: "image/png",
      createdAt: new Date().toISOString(),
    };
    await manager.save("pack-1", entry, Buffer.from("test"));
    await manager.delete("pack-1", "img-1");

    const result = await manager.get("pack-1", "img-1");
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/storage && npx vitest run src/__tests__/world-media-manager.test.ts`
Expected: FAIL — WorldMediaManager not found

- [ ] **Step 3: Implement WorldMediaManager**

```typescript
// packages/storage/src/managers/world-media-manager.ts
/**
 * File-based media manager for world packs
 *
 * Files stored at worlds/<packId>/media/<filename>
 * Manifest at worlds/<packId>/media/manifest.json
 */

import { readFile, writeFile, rm } from "fs/promises";
import { join } from "path";
import type { MediaEntry, MediaManifest } from "../schemas/media.js";
import { atomicWriteJSON } from "../utils/atomic-write.js";
import { ensureDir } from "../utils/ensure-dir.js";

export class WorldMediaManager {
  private worldsDir: string;

  constructor(rootDir: string) {
    this.worldsDir = join(rootDir, "worlds");
  }

  private mediaDir(packId: string): string {
    return join(this.worldsDir, packId, "media");
  }

  private manifestPath(packId: string): string {
    return join(this.mediaDir(packId), "manifest.json");
  }

  private async readManifest(packId: string): Promise<MediaManifest> {
    try {
      const content = await readFile(this.manifestPath(packId), "utf-8");
      return JSON.parse(content) as MediaManifest;
    } catch {
      return { entries: [] };
    }
  }

  private async writeManifest(packId: string, manifest: MediaManifest): Promise<void> {
    await ensureDir(this.mediaDir(packId));
    await atomicWriteJSON(this.manifestPath(packId), manifest);
  }

  async save(packId: string, entry: MediaEntry, data: Buffer): Promise<string> {
    const dir = this.mediaDir(packId);
    await ensureDir(dir);
    const filePath = join(dir, entry.filename);
    await writeFile(filePath, data);

    const manifest = await this.readManifest(packId);
    manifest.entries.push(entry);
    await this.writeManifest(packId, manifest);

    return filePath;
  }

  async get(packId: string, mediaId: string): Promise<{ entry: MediaEntry; path: string } | null> {
    const manifest = await this.readManifest(packId);
    const entry = manifest.entries.find((e) => e.id === mediaId);
    if (!entry) return null;
    return { entry, path: join(this.mediaDir(packId), entry.filename) };
  }

  async list(packId: string): Promise<MediaEntry[]> {
    const manifest = await this.readManifest(packId);
    return manifest.entries;
  }

  async listByEntity(packId: string, entityType: string, entityId: string): Promise<MediaEntry[]> {
    const manifest = await this.readManifest(packId);
    return manifest.entries.filter((e) => e.entityType === entityType && e.entityId === entityId);
  }

  async delete(packId: string, mediaId: string): Promise<void> {
    const manifest = await this.readManifest(packId);
    const entry = manifest.entries.find((e) => e.id === mediaId);
    if (!entry) return;

    try {
      await rm(join(this.mediaDir(packId), entry.filename), { force: true });
    } catch {
      // ignore
    }

    manifest.entries = manifest.entries.filter((e) => e.id !== mediaId);
    await this.writeManifest(packId, manifest);
  }
}
```

- [ ] **Step 4: Export from package index**

Add to `packages/storage/src/index.ts` after the FileMediaManager export:

```typescript
export { WorldMediaManager } from "./managers/world-media-manager.js";
```

- [ ] **Step 5: Run tests**

Run: `cd packages/storage && npx vitest run src/__tests__/world-media-manager.test.ts`
Expected: ALL PASS

- [ ] **Step 6: Build storage package**

Run: `pnpm --filter @mythxengine/storage build`
Expected: Clean build

- [ ] **Step 7: Commit**

```bash
git add packages/storage/src/managers/world-media-manager.ts packages/storage/src/__tests__/world-media-manager.test.ts packages/storage/src/index.ts
git commit -m "feat: add WorldMediaManager for world pack image storage"
```

---

### Task 2: World Media Serving Route

Add the Next.js API route to serve world pack images.

**Files:**

- Create: `apps/web/src/app/api/media/world/[packId]/[filename]/route.ts`

- [ ] **Step 1: Create the route**

```typescript
// apps/web/src/app/api/media/world/[packId]/[filename]/route.ts
/**
 * Serve media files from world pack storage.
 * Files stored at data/worlds/<packId>/media/<filename>
 */

import { readFile } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import { NextRequest, NextResponse } from "next/server";
import { DATA_DIR } from "@/lib/data-paths";

const MIME_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ packId: string; filename: string }> }
) {
  const { packId, filename } = await params;

  if (packId.includes("..") || filename.includes("..") || filename.includes("/")) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const filePath = join(DATA_DIR, "worlds", packId, "media", filename);

  if (!existsSync(filePath)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ext = filename.substring(filename.lastIndexOf(".")).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  const data = await readFile(filePath);

  return new NextResponse(data, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
```

- [ ] **Step 2: Type check**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean

- [ ] **Step 3: Commit**

```bash
git add "apps/web/src/app/api/media/world/[packId]/[filename]/route.ts"
git commit -m "feat: add world pack media serving route"
```

---

### Task 3: Style Coherence — Update defaults and prompt builders

Update `resolveStylePrefix()` to accept world aesthetic and remove hardcoded "vibrant colors".

**Files:**

- Modify: `packages/tools/src/imagegen/defaults.ts`
- Modify: `packages/tools/src/imagegen/generate-scene-image.ts`
- Modify: `packages/tools/src/imagegen/generate-portrait.ts`
- Modify: `packages/tools/src/imagegen/generate-item-art.ts`

- [ ] **Step 1: Update defaults.ts**

In `packages/tools/src/imagegen/defaults.ts`:

Change the 16-bit RPG preset:

```typescript
// OLD:
"16-bit RPG": "16-bit pixel art, retro RPG style, vibrant colors",
// NEW:
"16-bit RPG": "16-bit pixel art, retro RPG style",
```

Update `resolveStylePrefix` signature and implementation:

```typescript
/** Resolve a style string to its prompt prefix, optionally layering world aesthetic */
export function resolveStylePrefix(style?: string, worldAesthetic?: string): string {
  let prefix: string;
  if (!style) {
    prefix = STYLE_PRESETS[DEFAULT_STYLE];
  } else if (style in STYLE_PRESETS) {
    prefix = STYLE_PRESETS[style];
  } else {
    prefix = style;
  }

  if (worldAesthetic) {
    return prefix ? `${prefix}, ${worldAesthetic}` : worldAesthetic;
  }
  return prefix;
}
```

- [ ] **Step 2: Remove "vibrant colors" from generate-scene-image.ts**

In `packages/tools/src/imagegen/generate-scene-image.ts`, line ~94:

```typescript
// OLD:
parts.push("detailed environment, vibrant colors, fantasy RPG");
// NEW:
parts.push("detailed environment, fantasy RPG");
```

- [ ] **Step 3: Remove "vibrant colors" from generate-portrait.ts**

In `packages/tools/src/imagegen/generate-portrait.ts`, line ~99:

```typescript
// OLD:
parts.push("bust shot, detailed face, fantasy character, vibrant colors");
// NEW:
parts.push("bust shot, detailed face, fantasy character");
```

- [ ] **Step 4: Check generate-item-art.ts for hardcoded colors**

In `packages/tools/src/imagegen/generate-item-art.ts`, check the quality booster line. If it contains "vibrant colors", remove it. Current line:

```typescript
parts.push("centered composition, dark background, detailed, fantasy item");
```

This one is fine — no "vibrant colors". No change needed.

- [ ] **Step 5: Build and type check**

Run: `pnpm --filter @mythxengine/tools build && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean build

- [ ] **Step 6: Commit**

```bash
git add packages/tools/src/imagegen/defaults.ts packages/tools/src/imagegen/generate-scene-image.ts packages/tools/src/imagegen/generate-portrait.ts
git commit -m "feat: layered style prefix with world aesthetic, remove hardcoded vibrant colors"
```

---

### Task 4: Add worldMedia to ToolContext

Wire `WorldMediaManager` into the shared tool context so tools can access it.

**Files:**

- Modify: `packages/types/src/tools/shared.ts`
- Modify: `apps/web/src/lib/sqlite-tool-context.ts`

- [ ] **Step 1: Add worldMedia to ToolContext interface**

In `packages/types/src/tools/shared.ts`, inside the `ToolContext` interface (after `worldPacks`):

```typescript
export interface ToolContext {
  sessions: ISessionManager;
  worldPacks: IWorldPackManager;
  /** World pack media storage (optional — not available in MCP server) */
  worldMedia?: IWorldMediaManager;
  getRules: GetRulesFunction;
  eventBus: IEventBus;
}
```

Also add the interface definition above `ToolContext`:

```typescript
/** World media manager interface for cache checks in imagegen tools */
export interface IWorldMediaManager {
  listByEntity(
    packId: string,
    entityType: string,
    entityId: string
  ): Promise<Array<{ id: string; filename: string; role?: string }>>;
  save(
    packId: string,
    entry: {
      id: string;
      filename: string;
      mimeType: string;
      entityType?: string;
      entityId?: string;
      role?: string;
      sizeBytes?: number;
      createdAt: string;
    },
    data: Buffer
  ): Promise<string>;
}
```

- [ ] **Step 2: Wire into sqlite-tool-context.ts**

In `apps/web/src/lib/sqlite-tool-context.ts`:

Add import:

```typescript
import { WorldMediaManager } from "@mythxengine/storage";
import { DATA_DIR } from "./data-paths";
```

Add singleton:

```typescript
let _worldMediaManager: WorldMediaManager | null = null;

export function getWorldMediaManager(): WorldMediaManager {
  if (!_worldMediaManager) {
    _worldMediaManager = new WorldMediaManager(DATA_DIR);
  }
  return _worldMediaManager;
}
```

Update `createSqliteToolContext`:

```typescript
export function createSqliteToolContext(options?: { getRules?: GetRulesFunction }): ToolContext {
  return {
    sessions: getSessionManager(),
    worldPacks: getWorldPackManager(),
    worldMedia: getWorldMediaManager(),
    eventBus: createEventBusAdapter(),
    getRules: options?.getRules || defaultGetRules,
  };
}
```

- [ ] **Step 3: Build types package and type check web**

Run: `pnpm --filter @mythxengine/types build && pnpm --filter @mythxengine/tools build && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean build

- [ ] **Step 4: Commit**

```bash
git add packages/types/src/tools/shared.ts apps/web/src/lib/sqlite-tool-context.ts
git commit -m "feat: add worldMedia to ToolContext for image caching"
```

---

### Task 5: Lazy-Cache Gate in Imagegen Tools

Add cache-check to the three existing imagegen tools. On hit, return immediately. On miss, include worldPackId in the event payload for handler routing.

**Files:**

- Modify: `packages/tools/src/imagegen/generate-portrait.ts`
- Modify: `packages/tools/src/imagegen/generate-scene-image.ts`
- Modify: `packages/tools/src/imagegen/generate-item-art.ts`

- [ ] **Step 1: Add cache check to generate-portrait.ts**

At the top of the handler, after loading the session and determining entityType/entityId, add:

```typescript
// Check world pack media cache
const worldPackId = session.worldPackId;
if (worldPackId && entityId && ctx.worldMedia) {
  const cached = await ctx.worldMedia.listByEntity(worldPackId, entityType, entityId);
  const match = cached.find((e) => e.role === "portrait");
  if (match) {
    return {
      requestId: randomUUID(),
      prompt: "(cached)",
      quality: "lightning",
      entityType,
      entityId,
      message: `Portrait already exists for ${input.name || input.npcId || "character"}.`,
      imageUrl: `/api/media/world/${worldPackId}/${match.filename}`,
    };
  }
}
```

Also update the output interface to include optional `imageUrl`:

```typescript
export interface GeneratePortraitOutput {
  requestId: string;
  prompt: string;
  quality: string;
  entityType: "npc" | "archetype";
  entityId?: string;
  message: string;
  imageUrl?: string; // NEW — set on cache hit
}
```

Update the `buildPortraitPrompt` call to pass world aesthetic:

```typescript
// Load world aesthetic for style coherence
let worldAesthetic: string | undefined;
if (worldPackId) {
  const worldPack = await ctx.worldPacks.get(worldPackId);
  if (worldPack?.meta?.aesthetic?.visualStyle) {
    worldAesthetic = worldPack.meta.aesthetic.visualStyle;
  }
}

// In buildPortraitPrompt, update resolveStylePrefix call:
const stylePrefix = resolveStylePrefix(style, worldAesthetic);
```

Note: The `buildPortraitPrompt` function signature needs `worldAesthetic` added as a parameter so it can pass it through to `resolveStylePrefix`.

- [ ] **Step 2: Add cache check to generate-scene-image.ts**

Same pattern. Check `WorldMediaManager` for entityType="location" + locationId. Return cached URL on hit. Pass world aesthetic to `resolveStylePrefix`. Add `imageUrl?: string` to output interface.

- [ ] **Step 3: Add cache check to generate-item-art.ts**

Same pattern. Check `WorldMediaManager` for entityType="item" + itemId. Return cached URL on hit. Pass world aesthetic to `resolveStylePrefix`. Add `imageUrl?: string` to output interface.

- [ ] **Step 4: Build and type check**

Run: `pnpm --filter @mythxengine/tools build && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean build

- [ ] **Step 5: Commit**

```bash
git add packages/tools/src/imagegen/generate-portrait.ts packages/tools/src/imagegen/generate-scene-image.ts packages/tools/src/imagegen/generate-item-art.ts
git commit -m "feat: add lazy-cache gate and world aesthetic to imagegen tools"
```

---

### Task 6: Handler Save Routing

Update the Node imagegen handler to save to world pack media when entityId+worldPackId are present, otherwise save to session media.

**Files:**

- Modify: `apps/web/src/server/imagegen/handler.ts`

- [ ] **Step 1: Add WorldMediaManager import and instance**

At the top of `handler.ts`:

```typescript
import { FileMediaManager, WorldMediaManager } from "@mythxengine/storage";
// ...
const mediaManager = new FileMediaManager(DATA_DIR);
const worldMediaManager = new WorldMediaManager(DATA_DIR);
```

Remove the existing `FileMediaManager` import if it's there separately.

- [ ] **Step 2: Route save based on payload**

In the `processRequest` function, replace the save section:

```typescript
// Route save: world pack media (lazy-cache) vs session media (runtime)
const isWorldEntity = payload.entityId && payload.worldPackId;

if (isWorldEntity) {
  // Lazy-cache: save to world pack media
  await worldMediaManager.save(payload.worldPackId!, entry, imageBuffer);
  imageUrl = `/api/media/world/${payload.worldPackId}/${filename}`;
} else {
  // Runtime: save to session media
  await mediaManager.save(sessionId, entry, imageBuffer);
  imageUrl = `/api/media/${sessionId}/${filename}`;
}
```

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/server/imagegen/handler.ts
git commit -m "feat: route imagegen saves to world or session media based on payload"
```

---

### Task 7: generate_world_images Tool

Create the pre-bake tool that generates archetype portraits during world creation.

**Files:**

- Create: `packages/tools/src/imagegen/generate-world-images.ts`
- Modify: `packages/tools/src/index.ts`
- Modify: `apps/web/src/lib/active-tools.ts`

- [ ] **Step 1: Create the tool**

```typescript
// packages/tools/src/imagegen/generate-world-images.ts
/**
 * Generate World Images Tool
 *
 * Pre-bakes archetype portraits during world creation.
 * Calls pixelgen directly (not via event bus) since this runs
 * during world-gen phase, not during gameplay.
 */

import { randomUUID } from "crypto";
import { z } from "zod";
import { defineSharedTool } from "@mythxengine/types";
import { DEFAULT_NEGATIVE_PROMPT, RESOLUTION_PRESETS, resolveStylePrefix } from "./defaults.js";

const PIXELGEN_URL = process.env.PIXELGEN_URL || "http://localhost:7863";

export const GenerateWorldImagesInputSchema = z.object({
  packId: z.string().describe("World pack ID"),
  entityTypes: z
    .array(z.string())
    .optional()
    .default(["archetype"])
    .describe("Entity types to generate images for (default: archetype only)"),
});

export type GenerateWorldImagesInput = z.infer<typeof GenerateWorldImagesInputSchema>;

export interface GenerateWorldImagesOutput {
  generated: number;
  cached: number;
  failed: number;
  details: Array<{
    entityType: string;
    entityId: string;
    status: "generated" | "cached" | "failed";
    imageUrl?: string;
  }>;
}

export const generateWorldImagesTool = defineSharedTool({
  name: "generate_world_images",
  description:
    "Generate images for world pack entities (archetype portraits by default). Run after assemble_world_pack to pre-bake character select images.",
  inputSchema: GenerateWorldImagesInputSchema,

  handler: async (input, ctx): Promise<GenerateWorldImagesOutput> => {
    const worldPack = await ctx.worldPacks.get(input.packId);
    if (!worldPack) {
      throw new Error(`World pack not found: ${input.packId}`);
    }

    const worldAesthetic = worldPack.meta?.aesthetic?.visualStyle;
    const results: GenerateWorldImagesOutput = { generated: 0, cached: 0, failed: 0, details: [] };

    for (const entityType of input.entityTypes || ["archetype"]) {
      let entities: Array<{ id: string; name: string; description?: string }> = [];

      if (entityType === "archetype" && worldPack.archetypes) {
        entities = worldPack.archetypes.map((a) => ({
          id: a.id,
          name: a.name,
          description: a.visualDescription || a.description,
        }));
      }
      // Future: add location, npc, etc.

      for (const entity of entities) {
        // Check cache
        if (ctx.worldMedia) {
          const cached = await ctx.worldMedia.listByEntity(input.packId, entityType, entity.id);
          if (cached.length > 0) {
            results.cached++;
            results.details.push({
              entityType,
              entityId: entity.id,
              status: "cached",
              imageUrl: `/api/media/world/${input.packId}/${cached[0].filename}`,
            });
            continue;
          }
        }

        // Build prompt
        const stylePrefix = resolveStylePrefix(undefined, worldAesthetic);
        const promptParts = [stylePrefix, `portrait of ${entity.name}`];
        if (entity.description) {
          const firstSentence = entity.description.split(/[.!?]/)[0].trim();
          if (firstSentence) promptParts.push(firstSentence);
        }
        promptParts.push("bust shot, detailed face, fantasy character");
        const prompt = promptParts.filter(Boolean).join(", ");

        try {
          const response = await fetch(`${PIXELGEN_URL}/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt,
              negative_prompt: DEFAULT_NEGATIVE_PROMPT,
              width: RESOLUTION_PRESETS.portrait.width,
              height: RESOLUTION_PRESETS.portrait.height,
              steps: 4,
              cfg_scale: 1.5,
              quality: "lightning",
              pixel_cleanup: true,
              upscale_factor: 4,
            }),
          });

          if (!response.ok) {
            throw new Error(`pixelgen ${response.status}`);
          }

          const seed = parseInt(response.headers.get("X-Seed") || "0", 10);
          const imageBuffer = Buffer.from(await response.arrayBuffer());
          const mediaId = randomUUID();
          const filename = `${entityType}_${entity.id.slice(0, 16)}_${seed}.png`;

          if (ctx.worldMedia) {
            await ctx.worldMedia.save(
              input.packId,
              {
                id: mediaId,
                filename,
                mimeType: "image/png",
                entityType: entityType as
                  | "character"
                  | "npc"
                  | "monster"
                  | "item"
                  | "location"
                  | "scene",
                entityId: entity.id,
                role: "portrait",
                sizeBytes: imageBuffer.length,
                createdAt: new Date().toISOString(),
              },
              imageBuffer
            );
          }

          results.generated++;
          results.details.push({
            entityType,
            entityId: entity.id,
            status: "generated",
            imageUrl: `/api/media/world/${input.packId}/${filename}`,
          });
        } catch (err) {
          console.error(`[WorldImages] Failed to generate ${entityType}/${entity.id}:`, err);
          results.failed++;
          results.details.push({ entityType, entityId: entity.id, status: "failed" });
        }
      }
    }

    return results;
  },
});
```

- [ ] **Step 2: Export from tools index**

In `packages/tools/src/index.ts`, add:

```typescript
export { generateWorldImagesTool } from "./imagegen/generate-world-images.js";
```

Also export it from the imagegen barrel if one exists (`packages/tools/src/imagegen/index.ts`).

- [ ] **Step 3: Add to world-gen phase tools**

In `apps/web/src/lib/active-tools.ts`, add `"generate_world_images"` to the `"world-gen"` array.

- [ ] **Step 4: Build and type check**

Run: `pnpm --filter @mythxengine/tools build && npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean build

- [ ] **Step 5: Commit**

```bash
git add packages/tools/src/imagegen/generate-world-images.ts packages/tools/src/index.ts apps/web/src/lib/active-tools.ts
git commit -m "feat: add generate_world_images tool for pre-baking archetype portraits"
```

---

### Task 8: Integration Test — End-to-End Verification

Verify the full pipeline works by type-checking everything and running existing tests.

**Files:** None (verification only)

- [ ] **Step 1: Full build**

Run: `pnpm build`
Expected: All packages build cleanly

- [ ] **Step 2: Run storage tests**

Run: `cd packages/storage && npx vitest run`
Expected: All tests pass including new WorldMediaManager tests

- [ ] **Step 3: Run tools type check**

Run: `pnpm --filter @mythxengine/tools typecheck`
Expected: Clean

- [ ] **Step 4: Run web type check**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`
Expected: Clean

- [ ] **Step 5: Final commit with any fixes**

If any fixes were needed, commit them:

```bash
git add -A && git commit -m "fix: integration fixes for world pack image system"
```
