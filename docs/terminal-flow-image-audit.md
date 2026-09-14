# Terminal game flow and image audit

Audited 2026-09-13 against `origin/main` at `f18bfa32`. The original checkout was `19aa2b9b` on a merged feature branch; this report describes current main. This is a code and targeted-test audit, not a live-provider or desktop visual acceptance test.

Update: [#743](https://github.com/protoLabsAI/mythxengine/pull/743) subsequently fixed finding 1 for the web tool/entity paths. The broader [image generation and rendering audit](image-generation-rendering-audit.md) covers main `bae06202` and the remaining end-to-end gaps.

The default play surface is `/frame/:sessionId`. Its component is now **layout A, Crawler**, with a large scene viewport; the earlier **layout C, Terminal** inset survives in documentation and terminology. `frameLoop` defaults on; explicitly setting `NEXT_PUBLIC_FEATURE_FRAME_LOOP=false` restores legacy chat. The `GameViewport` setting named `terminal` only changes its decorative border. See [flags](../apps/web/src/lib/flags.ts) and [FrameSurface](../apps/web/src/components/frame/FrameSurface.tsx).

## Findings, in priority order

1. **P1 — Scene art ignores the image provider configured in Settings.** Already tracked in [#735](https://github.com/protoLabsAI/mythxengine/issues/735). The entity-image path reads runtime settings, while automatic frame art calls the shared client, which captures `IMAGE_API_URL` and `PIXELGEN_URL` at module import. A working Settings configuration can therefore coexist with an imageless game. Evidence: `packages/tools/src/imagegen/pixelgen-client.ts:11`, `apps/web/src/lib/entity-image-gen.ts:285`, and `apps/web/src/server/frames/scene-art.ts:195`.

2. **P1 — Shop rows lose their real item IDs.** `browse_shop` returns `items[].itemId`; the executor expects `id` and substitutes `item-1`, `item-2`, etc. The page now correctly includes a selected item in the next submitted action, but sends the synthetic ID. A model might recover from the accompanying name, but the identity supplied by the UI is wrong. Preserve the tool's `itemId` through projection and purchase submission. Evidence: `packages/tools/src/shop/browse-shop.ts:32`, `apps/web/src/server/frames/executor.ts:806`, and the page's `onSubmit`. Follow-up: **mythxengine-1**.

3. **P1 — Earlier dialogue can hide combat started later in the same turn.** The projector detects live combat, but the executor then applies dialogue, shop, and rest artifacts in fixed order, overwriting `sceneType`. Reproduced through the real SDK, tools, and SQLite: `start_dialogue` followed by `start_combat` produces a frame with an enemy in `combat` but `sceneType: "dialogue"`. `FrameSurface` consequently omits combat targeting and enemy portraits. Final-state precedence should determine the visible band. Evidence: `apps/web/src/server/frames/executor.ts:774` and `apps/web/src/components/frame/FrameSurface.tsx:320`. Follow-up: **mythxengine-2**.

4. **P2 — Generated NPC portraits do not reliably reach dialogue.** `start_dialogue` reads compiled NPC images and legacy `generation.generatedContent.npcs`; it does not read `session.npcs` or the world-media manifest. `generate_portrait` writes runtime NPC portraits to `session.npcs` and pack portraits to world media. Those images can exist while dialogue shows initials; a runtime-only NPC can also appear as “Unknown.” Evidence: `packages/tools/src/dialogue/start-dialogue.ts:80`, `packages/tools/src/imagegen/generate-portrait.ts:144`, and `:282`. Follow-up: **mythxengine-3**.

5. **P2 — A failed image download has no scene fallback.** Generation failures now resolve properly, but `SceneViewport` renders a ready URL with a plain `<img>` and no `onError`. A deleted media file or unreachable URL leaves a broken hero image; a ready slot also prevents automatic generation. Evidence: `apps/web/src/components/frame/FrameSurface.tsx`, `SceneViewport`, and `apps/web/src/server/frames/scene-art.ts`, `requestSceneArt`. Follow-up: **mythxengine-4**.

Existing related work: [#737](https://github.com/protoLabsAI/mythxengine/issues/737) covers residual pending-image cases, including missed events, storage failure, and process-wide cooldown; [#713](https://github.com/protoLabsAI/mythxengine/issues/713) covers turn/load recovery; [#715](https://github.com/protoLabsAI/mythxengine/issues/715) covers narrow/short-screen layout. These are not new findings.

## Game flow

```mermaid
flowchart TD
  A[New game / Continue / Lobby] --> B[sessionPlayHref]
  B --> C[Frame page: load current frame and history]
  C --> D{Fresh turn 0?}
  D -->|Yes| E[Submit automatic opening turn]
  D -->|No| F[Render saved beat and current HUD]
  F --> G[Player action or band choice]
  E --> H[POST frame/turn]
  G --> H
  H --> I[Admission check and GM tools]
  I --> J[Project state and merge narration / bands]
  J --> K[Persist frame and history]
  K --> F
  K --> L[Generate missing location art asynchronously]
  L --> M[Persist ready or none; publish image event]
  M --> F
```

- Session start initializes location and clocks. Each turn receives current state/world context and recent frame memory; older beats feed story pages.
- Free text submits immediately. Suggested actions prefill the input; in choice-only mode they submit directly. Combat selection appends the target; shop selection appends the item. Dialogue responses and rest options submit their text/label directly.
- Client and server admission guards prevent overlapping/stale frame mutations. A failed submission retains the parser draft. Push is a separate deterministic request tied to the expected frame and gates further actions until decided.
- Safe narration is revealed progressively; the UI holds scene bands until the narration reveal finishes. History is read-only, with up to 100 frames retained.
- Image work does not block narration or actions. Compiled location art is preferred in order `scene → banner → portrait`; if absent, world-media lookup uses those roles and finally its first entry. Missing art is requested after the frame is stored.
- Generation now settles all waiting frames to `ready` or `none`, with a 45-second outer timeout and a five-minute provider cooldown after failure. The page buffers image outcomes that arrive before their HTTP frame. Reload sanitizes abandoned pending slots. Residual recovery limitations remain in #737.

Sources: [page](<../apps/web/src/app/(frontend)/frame/[sessionId]/page.tsx>), [executor](../apps/web/src/server/frames/executor.ts), [projector](../apps/web/src/server/frames/project.ts), [scene art](../apps/web/src/server/frames/scene-art.ts), and [frame contract](../packages/types/src/frames.ts).

## What images actually render

| Image category                                                  | Frame rendering                                                                  | Production data path / limitation                                                                                                                                                                                            |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Location / environment scene                                    | **Yes**, one large viewport, cropped with `object-cover` and pixelated rendering | Compiled pack, world-media fallback, then automatic generation. Available across all scene types.                                                                                                                            |
| Location banner or portrait                                     | **Yes**, as fallback scene art                                                   | Uses the same viewport and crop; no separate banner presentation.                                                                                                                                                            |
| Dialogue NPC portrait                                           | **Yes**, 56px avatar                                                             | `start_dialogue.portrait → dialogue.npcPortraitUrl`; generated/runtime lookup gap above.                                                                                                                                     |
| Combat enemy portrait                                           | **Conditional**, 36px avatar                                                     | Projector reads `session.enemies[id].images.portrait.url`. Standard inline `start_combat` input has no image field, and `generate_portrait` targets NPCs/characters, so this is not a complete automatic enemy-art pipeline. |
| Shopkeeper portrait                                             | **Component only**, 28px avatar                                                  | Rendered only when shop flavor is nonempty. Executor always sets `keeperPortraitUrl: null` and `flavor: ""`; normal shop turns show none.                                                                                    |
| Player / companion portraits                                    | **No**                                                                           | `CharacterSnapshot` carries no portrait URL and `PartyPanel` explicitly renders initials.                                                                                                                                    |
| Item / equipment / loot art                                     | **No**                                                                           | Shop items have no image field or image renderer; no loot scene type or reveal band.                                                                                                                                         |
| Faction banners, maps, clue art, arbitrary inline illustrations | **No dedicated path**                                                            | No corresponding frame slot. These do not appear merely because another subsystem can generate/store them.                                                                                                                   |

Sources: [PartyPanel](../apps/web/src/components/frame/PartyPanel.tsx), [bands](../apps/web/src/components/frame/bands), [snapshots](../packages/types/src/snapshots.ts), [portrait wrapper](../apps/web/src/components/frame/InitialsAvatar.tsx), and [start combat](../packages/tools/src/combat/start-combat.ts).

The frame scene types are exactly **exploration, combat, dialogue, shop, rest**. Rest has a renderable choice UI, but the executor currently creates `options: []` after `take_rest`, so it is an outcome presentation rather than a rest-planning menu. Scene art is location-based: `generate_scene_image` and `generate_item_art` are absent from active frame tool lists, and the executor does not map their outputs into arbitrary illustrated beats. These capability decisions are tracked together in **mythxengine-5**.

Legacy chat is broader: `ImageCard` supports `scene | portrait | item`, and `GameChatMessages` routes image display tools and generated portrait/item results into those cards. That capability is not inherited by `FrameSurface`. See [ImageCard](../apps/web/src/components/game-events/ImageCard.tsx), [chat rendering](../apps/web/src/components/chat/GameChatMessages.tsx), and [active tools](../apps/web/src/lib/active-tools.ts).

## File formats

Both world and session media routes explicitly serve **PNG, JPG/JPEG, WebP, and GIF** with image MIME types. Generated assets are saved as **PNG**; default scene generation is **1024×768**, portrait generation **768×768**. Frame URLs have no extension validator; rendering ultimately depends on the browser and response. SVG and AVIF are not explicitly mapped by these media routes and receive the generic fallback MIME type; they are not verified supported formats here.

Sources: [world media route](../apps/web/src/app/api/media/world/[packId]/[filename]/route.ts), [session media route](../apps/web/src/app/api/media/[sessionId]/[filename]/route.ts), [generation client](../packages/tools/src/imagegen/pixelgen-client.ts), and [presets](../packages/tools/src/imagegen/defaults.ts).

## Validation and handoff

- Current main: **137 tests passed in 12 files**, covering frame components, page interactions, admission, executor, image lifecycle, resolution, push, memory, and scenario goldens.
- Command: `pnpm --filter @mythxengine/web test src/server/frames/__tests__ src/components/frame/__tests__ 'src/app/(frontend)/frame/[sessionId]/__tests__'`.
- Refreshed workspace builds first after identifying stale `dist` exports from the original checkout. The initial current-main run failed because the old storage build lacked `sessions.create`; the refreshed run passed.
- One temporary integration reproduction confirmed the mixed dialogue/combat bug. It was removed after the audit; no gameplay code or permanent tests changed.
- Do not reopen the original checkout's shared-image waiter, endless generation pulse, lost shop selection, or choice-only submission bugs: current main already fixes them.
- Five Beads follow-ups are included under the session's explicit AGENTS instructions. The repository handoff says Beads was previously retired; the supplied session instruction takes precedence for this audit. Existing GitHub issues are linked rather than duplicated.

Suggested order: fix #735 and shop identity, fix scene-type precedence, unify portrait lookup, then decide which missing image categories belong in the frame experience.
