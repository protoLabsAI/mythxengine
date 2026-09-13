# Image generation and rendering: end-to-end audit

Audited 2026-09-13 against main `bae06202`, including the newly merged [#743](https://github.com/protoLabsAI/mythxengine/pull/743). Extends the [frame-flow audit](terminal-flow-image-audit.md). Scope: world baking, entity generation/upload/approval, gameplay tools, standalone generation, optional Python bridge, provider requests, media persistence, and rendering. No live model/GPU requests or production-data mutations were used.

**The largest remaining problem is image ownership and lookup, not the ability to generate pixels.** A generated image, an approved current image, and a historical image reference are not consistently distinguished. This causes preview leakage, invisible accepted edits, overwritten/deleted files, and lost manifest entries. The Settings-provider divergence from the first audit is now fixed for the web tool/entity paths by #743.

## 1. The complete path

```mermaid
flowchart TD
  Settings[Settings: Image Gen] --> Config[Persisted imagegen-config.json]
  Env[Operator environment] --> Resolve[Resolve config per call]
  Config --> Resolve

  Forge[Forge / world assembly] --> Bake[generate_world_images]
  Browser[World browser: Generate] --> Entity[generateEntityImage]
  Play[Frame / gameplay tools] --> Tools[Scene / portrait / item tools]
  Bake --> Client[Shared callPixelgen client]
  Entity --> Client
  Tools --> Client
  Resolve --> Client
  Client --> Pixelgen[Pixelgen HTTP API]
  Client --> Gateway[Images API: base64 response]

  UI[Standalone generator] --> Hook[useImageGen]
  Hook --> WS[Game WebSocket / imagegen request bus]
  WS --> Handler[In-process HTTP handler]
  Resolve --> Handler
  Handler --> Pixelgen
  WS -. optional sidecar .-> Bridge[Python bridge]
  Bridge --> Pixelgen
  Bridge --> Gateway
  Bridge --> CMS[Legacy CMS upload / inline data URL]

  Pixelgen --> GPU[SDXL + Lightning + Tiny VAE]
  GPU --> Cleanup[Grid detection / palette / nearest-neighbor upscale]
  Cleanup --> PNG[PNG bytes]
  PNG --> Store[World or session media files + manifest]
  Gateway --> Store
  Upload[World browser: Upload] --> Store
  Store --> Preview[Pending / promote / discard]
  Store --> Read[Entity hydration / archetype lookup / frame projection]
  Store --> Routes[Media GET routes]
  Preview --> Read
  Read --> Render[Browser / wizard / frame / chat]
  Routes --> Render
  Handler --> Events[Progress / completion events]
  Events --> Hook
```

The diagram shows logical data movement: callers save the bytes returned by providers. The Python bridge does not use the current local-media persistence path.

| Entry point                     | Prompt and configuration                                                         | Execution and persistence                                                                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forge: `/api/generate/run`      | Compiled entity details and shared markdown templates; injected runtime config   | Awaits a sequential bake of six entity types after text compilation. Cache by entity/role. Saves world media; failures count toward bake results.                   |
| Shared `assemble_world_pack`    | Same bake tool                                                                   | Automatically bakes archetype portraits when world media exists.                                                                                                    |
| World browser Generate          | Web helper's own prompt builder, world style, first visual sentence, type suffix | REST call with 30s shared-client timeout. Saves canonical replacement or pending preview.                                                                           |
| World browser Upload            | No generation                                                                    | Accepts PNG/JPEG/WebP, nonempty and at most 8 MiB; saves a unique uploaded asset as canonical or pending. Validation checks declared MIME/size, not image decoding. |
| Frame missing scene             | Shared scene tool; current location ID                                           | Persist pending frame first, generate detached, settle waiting frames to ready/none, publish frame-addressed image event.                                           |
| Agent portrait/item/scene tools | Shared markdown templates; cache first                                           | Shared client, world/session media, tool-result URL. Portrait runtime-NPC path also writes back to the NPC. Consumer support varies.                                |
| Standalone Pixel Gen            | User prompt, local style/resolution/cleanup controls                             | WebSocket → in-process handler → pixelgen. Session media by default; entity context can route to world media. Completion event carries URL.                         |
| Optional Python sidecar         | Separate environment configuration                                               | Replaces only the WebSocket request consumer. Queues requests; attempts CMS upload, then falls back to a data URL.                                                  |
| Offline bake scripts            | Operator inputs / world entities                                                 | Call shared tooling directly; currently contain unmigrated call contracts (finding 6).                                                                              |

Sources: [Forge bake](../apps/web/src/app/api/generate/run/route.ts), [assembly](../packages/tools/src/generation/assemble.ts), [bulk bake](../packages/tools/src/imagegen/generate-world-images.ts), [entity helper](../apps/web/src/lib/entity-image-gen.ts), [frame lifecycle](../apps/web/src/server/frames/scene-art.ts), [WebSocket hook](../apps/web/src/hooks/useImageGen.ts), [handler](../apps/web/src/server/imagegen/handler.ts), [bridge](../services/imagegen/src/imagegen/main.py).

## 2. Provider, prompt, and sizing contracts

After #743, web settings persist to `DATA_DIR/imagegen-config.json`, and the shared client receives config at call time. Precedence is **explicit Settings pixelgen URL → operator Images API → operator pixelgen URL → disabled**. The shared web tool context injects the resolver; missing configuration produces no network call. The standalone in-process handler still only speaks direct pixelgen, so an Images-API-only setup works for entity/gameplay generation but not that workspace. The Python bridge has its own environment-based configuration.

Prompt construction remains split:

- Shared tools use `portrait.md`, `scene.md`, `item.md` plus per-type negative templates. Bulk bake reads compiled entities; gameplay helpers often read legacy session-generated content instead (finding 5).
- Entity editing uses `buildPrompt` inside `entity-image-gen.ts` and one generic negative prompt. Monster generation explicitly asks for full-body composition here, while bulk monsters use the portrait template.
- Standalone controls compose user text and style presets. The older detailed generator exposes LoRA choices that the in-process handler never forwards. The current compact page uses text style prefixes instead.
- `apps/web/src/lib/image-prompt-builder.ts` defines another rich set of role builders, but a repository reference search found no active importers; its capabilities should not be counted as connected UI behavior.

| Entity    | Canonical role | World bake / gameplay preset | Entity-editor preset |
| --------- | -------------- | ---------------------------- | -------------------- |
| Archetype | portrait       | 768×768                      | 768×768              |
| NPC       | portrait       | 768×768                      | 768×768              |
| Monster   | portrait       | 768×768                      | 768×768              |
| Location  | scene          | 1024×768                     | 1024×640             |
| Item      | icon           | 768×768                      | 512×512              |
| Faction   | banner         | 1024×576                     | 1024×512             |

These are **requested generation sizes**, not guaranteed output sizes. Pixelgen loads SDXL, a four-step Lightning LoRA, and Tiny VAE; cleanup detects the pixel grid, downsamples, optionally reduces the palette, then upsamples with nearest-neighbor interpolation. The resulting dimensions can differ. Its Images API compatibility endpoint fixes generation/cleanup defaults and returns base64; the shared client sends only model, prompt, size, count, and response format on that path.

Sources: [config](../apps/web/src/server/imagegen-config.ts), [client](../packages/tools/src/imagegen/pixelgen-client.ts), [templates](../packages/tools/src/imagegen/prompt-loader.ts), [presets](../packages/tools/src/imagegen/defaults.ts), [GPU pipeline](../services/pixelgen/src/pixelgen/pipeline.py), [HTTP service](../services/pixelgen/src/pixelgen/main.py), [cleanup](../services/pixelgen/src/pixelgen/pixeldetector.py).

## 3. Persistence and rendering

World files live under `worlds/<pack>/media`; session files under `sessions/<session>/media`. Each has a JSON manifest. SQLite stores compiled packs and game state, which can independently embed image URLs. A manifest entry carries ID, filename, MIME, entity type/ID, role, byte size, timestamp, and optional pending marker. It does not persist the full prompt/provider/seed/dimensions contract.

The world manager has three write policies: `save` appends/upserts by media ID, `replaceByRole` replaces a role and deletes prior files, and `saveAsPending` stages a preview for later promote/discard. Shared generation and the standalone handler use `save`; the editor uses replace/pending operations. Atomic JSON rename protects against partial files, but not concurrent read/modify/write loss across managers (finding 3).

Media routes serve PNG, JPEG, WebP, and GIF with explicit MIME mappings and one-year immutable caching. Upload accepts only the first three. The manifest itself is not consulted when serving a filename. Immutable caching is appropriate only if those URLs never change their bytes; entity-generated filenames currently violate that assumption.

| Surface                    | Actual image source and rendering                                                                                                                                                                                                      |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| World sourcebook           | Entities list hydration; archetype/NPC/monster portrait, location banner-before-scene, item icon-before-portrait, faction banner. `ImageSlot` uses `object-cover`; modal compares current/pending images and cache-busts preview URLs. |
| Character-selection wizard | Separate archetypes endpoint reads manifest portraits. Does not use compiled portrait URLs as fallback. Displays `ArchetypePortrait`; missing URL gets a placeholder.                                                                  |
| Default frame              | Compiled location art before manifest, `scene → banner → portrait`, then missing-art generation. Enemy/NPC avatars only where the frame carries URLs. Party is initials; no item/loot art slot. See the earlier matrix for details.    |
| Legacy chat                | Tool-output cards support scene/portrait/item. Scene/location cards and artifact panel add persistent scenery. `useLocationScene` reads only `images.scene`, unlike sourcebook/frame role fallbacks.                                   |
| Standalone Pixel Gen       | Latest completion URL rendered with `object-contain`; local hook state rather than a persisted gallery. Progress is coarse 10% generating / 90% saving / completion, not GPU-step telemetry.                                           |
| Story-book component       | Has an optional hero URL slot; repository references show fixtures/component support, not a connected production image producer.                                                                                                       |

The schema also declares `fullBody`, `token`, world images, and encounter images. Those declarations exceed the six entity types and four canonical roles wired into the editor. A declared role is not evidence of a generator, entity association, or renderer.

Sources: [world manager](../packages/storage/src/managers/world-media-manager.ts), [session manager](../packages/storage/src/managers/media-manager.ts), [manifest schema](../packages/storage/src/schemas/media.ts), [entity hydration](../apps/web/src/app/api/worlds/[worldId]/entities/route.ts), [archetypes](../apps/web/src/app/api/worlds/[worldId]/archetypes/route.ts), [modal](../apps/web/src/components/world-browser/EntityImageEditModal.tsx), [location hook](../apps/web/src/hooks/useLocationScene.ts), [compact generator](../apps/web/src/components/imagegen/ImageGenCompact.tsx).

## 4. Findings and reproduction evidence

### 1 — P1: Preview/replacement asset lifecycle can destroy accepted art

Entity generation names files `<type>_<entity>_<role>_<seed>.png`. The Images API client supplies seed `0` when the caller supplies no seed; therefore repeated entity generations share a filename. `saveAsPending` writes bytes before separating canonical and pending manifest entries. **Reproduced:** generate canonical A, generate pending B through a mocked Images API, observe identical URLs and B's bytes at A's path; discard B, and A's manifest entry remains but its file is gone. This also makes immutable HTTP caching stale.

Separately, replacing/promoting removes prior files without checking saved `GameFrame`/history URLs, so previously viewed art can become a 404. Use immutable unique asset URLs and separate the current-role pointer from asset retention. **[mythxengine-6](https://github.com/protoLabsAI/mythxengine/issues/745)**. Evidence: `entity-image-gen.ts`, generated filename; `pixelgen-client.ts`, Images API result; `world-media-manager.ts`, pending/discard/promote/replace.

### 2 — P1: Readers disagree about which image is approved and current

**Reproduced:** generating a first pending NPC portrait makes it appear in normal entities GET, even though `listByEntity` correctly reports no canonical image. The route calls `list()` and never filters `pending`; the archetype endpoint has the same omission. Conversely, with a compiled portrait URL, promoting a new canonical portrait still returns the old compiled URL after refetch. Frame projection likewise prefers compiled art. The modal's temporary local update cannot fix these read paths.

Use one canonical resolver: explicit accepted overrides, then bundled defaults; never expose pending outside preview reads. **[mythxengine-7](https://github.com/protoLabsAI/mythxengine/issues/746)**. Evidence: entities route lines around 48–83; archetypes route around 125; frame `project.ts` location resolution.

### 3 — P1: Successful concurrent writes can lose media records

World locks belong to individual `WorldMediaManager` instances. The standalone handler creates its own instance while tool/editor paths use another. Session `FileMediaManager` has no read/modify/write lock at all. **Isolated real-filesystem reproduction:** 20 concurrent world writes across two managers retained 10 manifest entries; 20 concurrent session writes retained 1. Every save resolved. These are observed counts from one run, not guaranteed counts; the race is the defect. Orphaned bytes may still be directly accessible, but entity lookup loses them.

Coordinate writes by storage root and world/session identity, including mixed replace/promote/delete operations. **[mythxengine-8](https://github.com/protoLabsAI/mythxengine/issues/747)**.

### 4 — P2: Standalone Cancel does not cancel, and requests can remain busy indefinitely

The hook sends `IMAGEGEN_CANCEL`; the default handler ignores all events except `IMAGEGEN_REQUEST`. **Reproduced:** cancel an in-flight mocked request, release its response, and receive `IMAGEGEN_COMPLETE` after saving. No abort signal is supplied to the provider fetch. The handler has no request deadline/queue, and the hook installs its 30-second lost-request timer only when restoring on mount, not for newly submitted work. Reconnection does not retrieve persisted job status; a missed completion can strand the UI.

Implement an explicit job lifecycle with cancellation, deadlines, and status recovery. Bulk bake separately awaits every entity serially, so an unreachable provider can cost up to roughly 30 seconds per uncached entity before delivery completes. **[mythxengine-9](https://github.com/protoLabsAI/mythxengine/issues/748)**; frame-specific residual recovery remains tracked in [#737](https://github.com/protoLabsAI/mythxengine/issues/737).

### 5 — P2: Gameplay generation can use the wrong subject data and storage scope

Scene/item/non-runtime-NPC helpers resolve subjects from legacy `session.generation.generatedContent`; they load the compiled world for aesthetic data but not the requested entity's visual description. Existing-pack cache misses can therefore generate a location ID, “mysterious figure,” or “mysterious item.” Portrait generation classifies `characterId` as `archetype` and, when a pack exists, writes world media under the character ID rather than session-character media. That neither updates the real archetype nor supplies a party portrait.

Unify entity resolution before prompt construction and distinguish world entities from session actors. **[mythxengine-10](https://github.com/protoLabsAI/mythxengine/issues/749)**; the dialogue-consumer mismatch is already **mythxengine-3**. Evidence: [scene tool](../packages/tools/src/imagegen/generate-scene-image.ts), [portrait tool](../packages/tools/src/imagegen/generate-portrait.ts), [item tool](../packages/tools/src/imagegen/generate-item-art.ts).

### 6 — P2: Offline baking callers do not satisfy current tool contracts

`scripts/bake-pack.ts:209` still calls `callPixelgen(params)` despite its required config argument after #743. `scripts/generate-bundled-packs.ts` invokes the bulk handler with only `packId`, bypassing the schema default for `entityTypes`, and its partial context lacks `imageGen`. These paths need migration and smoke coverage; the web-context fix does not update arbitrary callers. **[mythxengine-11](https://github.com/protoLabsAI/mythxengine/issues/750)**. Verified from call sites; the full scripts were not run because they perform world/model work.

### 7 — P2: Metadata and exposed controls overstate what reaches the provider

Cleanup can change dimensions, but pixelgen does not emit the `X-Width`/`X-Height` headers the standalone handler expects; it reports requested dimensions instead. The Images API client drops seed, negative prompt, step/CFG and cleanup controls, then reports the requested seed or `0` as if known. Legacy generator LoRA controls are also ignored. Manifest entries lack enough provenance to reproduce or explain an image after reload.

Return measured output dimensions, persist provenance, and expose only supported controls for the selected backend. **[mythxengine-12](https://github.com/protoLabsAI/mythxengine/issues/751)**. This is source-verified; no GPU quality comparison was performed.

### 8 — P3: Optional Python bridge is not equivalent to the default path

`IMAGEGEN_SIDECAR=true` disables the in-process consumer, but the bridge always calls txt2img, does not use its in-flight cancellation token, and uploads to PayloadCMS `/api/media`. The current app has media GET routes, not that CMS upload endpoint. Against the current app without a separate CMS, upload falls back to an inline data URL with no durable world/session manifest association. A standalone preview can render while entity/history lookup has nothing to retrieve. Explicitly support and align this branch, or retire it. **[mythxengine-13](https://github.com/protoLabsAI/mythxengine/issues/752)**.

## 5. What to fix first

1. Make each generated/uploaded asset immutable, and make preview, canonical selection, and history retention separate operations.
2. Centralize canonical lookup and serialize storage writes across all callers.
3. Give standalone and frame generation a consistent job/result lifecycle; keep frame narration independent of image latency.
4. Align entity identity, prompts, provider capabilities, dimensions, and provenance; migrate offline/sidecar callers.
5. Then add desired rendering capabilities—party portraits, item/loot art, richer enemy art—on that shared contract. Existing frame follow-up: **mythxengine-5**.

## 6. Validation and limits

- **228 existing targeted tests passed:** 181 web tests (17 files), 11 shared image-client/tool tests (2 files), 36 media-storage tests (2 files).
- **Four additional temporary integration reproductions passed**, demonstrating the current incorrect behavior: pending leakage, compiled-URL precedence, destructive filename reuse, and ignored cancellation. They used isolated SQLite/filesystem fixtures and mocked provider responses, and were removed after recording evidence.
- Two real-filesystem concurrency experiments reproduced manifest loss with isolated temporary directories, then removed those directories.
- Refreshed workspace builds after incorporating #743. No gameplay/source implementation changed. No live-provider generation, visual-quality judgment, desktop acceptance, or Python GPU/service execution is claimed.
- Eight new follow-ups are recorded as **mythxengine-6 through mythxengine-13**. The prior five remain open; the old Settings finding is superseded by #743.

## 7. GitHub follow-ups

| Priority | Issue                                                                                                                                                   | Audit tracking   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| P1       | [#745: Make image assets immutable across previews, replacements, and history](https://github.com/protoLabsAI/mythxengine/issues/745)                   | `mythxengine-6`  |
| P1       | [#746: Use one canonical image resolver that excludes previews and honors accepted replacements](https://github.com/protoLabsAI/mythxengine/issues/746) | `mythxengine-7`  |
| P1       | [#747: Serialize media manifest writes across manager instances and session writers](https://github.com/protoLabsAI/mythxengine/issues/747)             | `mythxengine-8`  |
| P2       | [#748: Implement standalone image job cancellation, deadlines, and recovery](https://github.com/protoLabsAI/mythxengine/issues/748)                     | `mythxengine-9`  |
| P2       | [#749: Resolve gameplay image subjects and storage scope from canonical entity identity](https://github.com/protoLabsAI/mythxengine/issues/749)         | `mythxengine-10` |
| P2       | [#750: Migrate offline image baking callers to the explicit provider contract](https://github.com/protoLabsAI/mythxengine/issues/750)                   | `mythxengine-11` |
| P2       | [#751: Preserve actual image dimensions, provenance, and supported provider controls](https://github.com/protoLabsAI/mythxengine/issues/751)            | `mythxengine-12` |
| P3       | [#752: Align or retire the optional Python imagegen bridge](https://github.com/protoLabsAI/mythxengine/issues/752)                                      | `mythxengine-13` |
