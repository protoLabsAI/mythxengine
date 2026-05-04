# Dynamic Components + Imagegen Audit

> **🗃️ ARCHIVED — pre-integration audit, work has since landed.** Most
> of the punch list in this doc was executed in PRs #316–#321 (the
> AgentToolCatalog work — Phases 1–5):
>
> - **`SERVER_DISPLAY_TOOLS` grew from 2 → 13** (added `tick_clock`,
>   `update_character`, `buy_item`, `sell_item`, `take_rest`,
>   `push_roll`, `resist_consequence`, `reveal_lead`, `advance_time`,
>   `set_party_location`, `update_relationship`)
> - **5 stale `show*` companion tools were retired** (`showCharacterUpdate`,
>   `showStressChange`, `showClockTick`, `showRestResult`,
>   `showInventoryChange`) — their cards now auto-render from the
>   underlying server tool's output
> - **4 missing display cards added** (`LeadRevealCard`, `TimePassCard`,
>   `LocationChangeCard`, `RelationshipChangeCard`)
> - **`requestSelection` consolidated into `requestPartyActions`**
>
> For the **current** state of dynamic components, read:
>
> - [`docs/agent-dynamic-components-inventory.md`](../agent-dynamic-components-inventory.md) — canonical live inventory
> - [`stories/9-Features/Chat/AgentToolCatalog.stories.tsx`](../../stories/9-Features/Chat/AgentToolCatalog.stories.tsx) — Storybook page with every tool + its card, side by side
> - [`docs/dev/langgraph/chat-architecture.md`](../dev/langgraph/chat-architecture.md) — the dispatch sets in their architectural context
>
> The imagegen-pipeline section (Part 2) of this doc is still
> structurally accurate — pixelgen → client → media → ImageCard. If
> you need the imagegen layer details, that part holds up.

---

> **Audit date:** 2026-05-01
> **Branch:** `docs/dynamic-components-audit`
> **Purpose:** map the chat-with-rich-cards rendering pipeline + image generation subsystem ahead of integration work. The strategic frame: SoloView stays primary, chat is canonical, dynamic components render inline as tool results.

## Executive summary

- **The chat already does most of the work we'd otherwise build.** `GameChatMessages.tsx` has a `renderDisplayTool` switch that handles ~20 display tools — including `showSceneImage`, `showPortrait`, `showItemArt`, `showDiceRoll`, `showTestOutcome`, `showAttackResult`, plus interactive forms (`showDialogue`, `showShop`, `requestCombatAction`, etc.).
- **2 server tools auto-render inline** (`roll_test` → `TestOutcomeCard`, `attack` → `AttackResultCard`) via the `SERVER_DISPLAY_TOOLS` registry. Most other server tools dump JSON.
- **Imagegen is plumbed end-to-end.** Pixelgen service (Python/SDXL at `services/imagegen/`) → HTTP client (`pixelgen-client.ts`) → storage (`data/worlds/<id>/media/`) → serving (`/api/media/world/<packId>/<file>`) → display (`ImageCard`). All five layers work.
- **The real gap: no automation between `generate_*` tools and `show*` display tools.** Agent calls `generate_portrait`, gets a URL, then must _manually_ call `showPortrait` to render. No bridge.
- **Imagegen tools are still MCP orphans** (per the previous tool-inventory audit). Five-line fix to register them.

The integration work is wiring, not greenfield — exactly what we hoped for.

---

## Part 1: Component-to-tool wire-up

### Currently wired (renders inline in chat)

| Tool                  | Component                            | Render path                                           | Type                                |
| --------------------- | ------------------------------------ | ----------------------------------------------------- | ----------------------------------- |
| `roll_test`           | `TestOutcomeCard`                    | `GameChatMessages.tsx:404-423` (SERVER_DISPLAY_TOOLS) | server tool, auto-rendered          |
| `attack`              | `AttackResultCard`                   | `GameChatMessages.tsx:425-440`                        | server tool, auto-rendered          |
| `showDiceRoll`        | `DiceRollCard`                       | `GameChatMessages.tsx:217-226`                        | client display tool                 |
| `showTestOutcome`     | `TestOutcomeCard`                    | `GameChatMessages.tsx:228-244`                        | client display tool                 |
| `showAttackResult`    | `AttackResultCard`                   | `GameChatMessages.tsx:246-260`                        | client display tool                 |
| `showCharacterUpdate` | `CharacterUpdateCard`                | `GameChatMessages.tsx:262-276`                        | client display tool                 |
| `showStressChange`    | `StressChangeCard`                   | `GameChatMessages.tsx:278-290`                        | client display tool                 |
| `showClockTick`       | `ClockTickCard`                      | `GameChatMessages.tsx:292-305`                        | client display tool                 |
| `showRestResult`      | `RestResultCard`                     | `GameChatMessages.tsx:307-331`                        | client display tool                 |
| `showInventoryChange` | `InventoryChangeCard`                | `GameChatMessages.tsx:333-344`                        | client display tool                 |
| `showSceneImage`      | `ImageCard` (`imageType="scene"`)    | `GameChatMessages.tsx:349-363`                        | client display tool                 |
| `showPortrait`        | `ImageCard` (`imageType="portrait"`) | `GameChatMessages.tsx:349-363`                        | client display tool                 |
| `showItemArt`         | `ImageCard` (`imageType="item"`)     | `GameChatMessages.tsx:349-363`                        | client display tool                 |
| `revealPrivateInfo`   | `PrivateRevealCard`                  | `GameChatMessages.tsx:365-374`                        | client display tool                 |
| `showDialogue`        | `DialogueStage`                      | `GameChatMessages.tsx:460-529`                        | interactive (blocks until response) |
| `showShop`            | `ShopStage`                          | `GameChatMessages.tsx:531-595`                        | interactive                         |
| `requestCombatAction` | `CombatActionForm`                   | `GameChatMessages.tsx:597-654`                        | interactive                         |
| `requestConfirmation` | `ConfirmationForm`                   | `GameChatMessages.tsx:656-713`                        | interactive                         |
| `requestSelection`    | `SelectionForm`                      | `GameChatMessages.tsx:715-772`                        | interactive                         |
| `requestPartyActions` | `ActionRound`                        | `GameChatMessages.tsx:776-896`                        | interactive                         |

### Partially wired (rendered somewhere, not inline)

| Component       | Tool source                                    | Where rendered today          | Gap                                                                                                                          |
| --------------- | ---------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `OutcomePanel`  | `roll_test` / `attack`                         | Drawer panel in `SoloView`    | Subscribes to `TEST_RESOLVED` / `DICE_ROLLED` event-bus events instead of chat tool calls — duplicate of inline outcome card |
| `ArtifactPanel` | `showSceneImage` / `showPortrait`              | Side drawer in `SoloView`     | Parses `UIMessage[]` for tool calls (via `useArtifactState`) and shows the latest portrait/scene — duplicates chat rendering |
| `ScenePanel`    | `frame_scene` / `showSceneImage`               | Side drawer in `SoloView`     | Parses messages for `showSceneImage` + `frame_scene` — also duplicates rendering, with placeholder fallback                  |
| `HPBar`         | `attack` / `apply_damage` / `update_character` | `CharacterBar` in party panel | Reads from `GameStateContext`, no inline animation on damage in chat                                                         |

### Not wired (component exists, no chat render path)

| Component            | Likely triggering tool                      | Proposed render context                                 |
| -------------------- | ------------------------------------------- | ------------------------------------------------------- |
| `OutcomeBadge`       | `roll_test` / `attack`                      | Inline-compact (CRIT / SUCCESS / FAIL chip), or in HUD  |
| `ClockDisplay`       | `tick_clock` / `start_situation_clock`      | Drawer panel + HUD                                      |
| `ConditionBadge`     | `add_combat_condition` / `update_character` | Character card in party panel + inline on application   |
| `TurnIndicator`      | `start_turns` / `advance_turn`              | HUD bar + combat area                                   |
| `TurnOrderDisplay`   | `roll_initiative` / `start_combat`          | Inline card on combat init                              |
| `TurnOrderBar`       | (same as above)                             | Compact HUD variant                                     |
| `StressBar`          | stress changes                              | Character card in party panel                           |
| `SituationPanel`     | `start_situation_clock` / `tick_clock`      | Drawer panel (already used; not hooked to tool outputs) |
| `GMMovesSuggestion`  | GM guidance engine                          | Side panel or inline                                    |
| `AISuggestionsPanel` | AI suggestions engine                       | Side panel                                              |

---

## Part 2: Image generation

### Subsystem map

| Layer                          | Files                                                                                                                            | State                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Pixelgen service (Python/SDXL) | `services/imagegen/` (Docker)                                                                                                    | ✅ Working. HTTP `POST /generate`. Default URL `http://ava:7863`, configurable via `PIXELGEN_URL`.                           |
| Shared tools                   | `packages/tools/src/imagegen/{generate-portrait,generate-scene-image,generate-item-art,generate-world-images}.ts`                | ✅ Implemented. Use `defineSharedTool`.                                                                                      |
| Client lib                     | `packages/tools/src/imagegen/pixelgen-client.ts:40-142`                                                                          | ✅ Working. `generateAndSave()` posts to service, saves buffer, returns `{ imageUrl, requestId, ... }`.                      |
| Prompt loader                  | `packages/tools/src/imagegen/prompt-loader.ts` + `templates/`                                                                    | ✅ Implemented. `compileImagePrompt(template, vars)`.                                                                        |
| Defaults                       | `packages/tools/src/imagegen/defaults.ts`                                                                                        | ✅ Style / quality defaults.                                                                                                 |
| MCP server registration        | `packages/mcp-server/src/tools/index.ts`                                                                                         | ❌ **ORPHAN.** `imagegenTools` exported from `@mythxengine/tools` but not in `allTools` array. Confirms the inventory audit. |
| Web tool registration          | `apps/web/src/app/api/chat/route.ts` (via `@mythxengine/tools` re-export chain)                                                  | ✅ Tools available to Anthropic SDK in the chat route.                                                                       |
| Display tools                  | `apps/web/src/lib/client-tools.ts:174-202`                                                                                       | ✅ `showSceneImage`, `showPortrait`, `showItemArt` defined.                                                                  |
| Chat rendering                 | `apps/web/src/components/chat/GameChatMessages.tsx:349-363`                                                                      | ✅ `ImageCard` rendered for the three image display tools.                                                                   |
| Storage                        | `data/worlds/<packId>/media/` and `data/sessions/<sessionId>/media/`                                                             | ✅ Auto-saved by `generateAndSave()`.                                                                                        |
| Serving                        | `apps/web/src/app/api/media/[sessionId]/[filename]/route.ts` and `apps/web/src/app/api/media/world/[packId]/[filename]/route.ts` | ✅ Both routes exist and serve from disk.                                                                                    |
| Side-panel rendering           | `apps/web/src/components/game/{ArtifactPanel,ScenePanel}.tsx`                                                                    | ⚠️ Duplicates inline chat rendering by parsing the `UIMessage[]` stream.                                                     |

### End-to-end status

**A working path exists today:**

1. Agent calls `generate_portrait` (or `generate_scene_image` / `generate_item_art`)
2. Tool handler → `pixelgenClient.generateAndSave()`
3. HTTP `POST /generate` to pixelgen service → SDXL → image buffer returned
4. Buffer written to `data/.../media/<id>.png`, served at `/api/media/world/<packId>/<file>`
5. Tool returns `{ imageUrl, requestId, ... }` to agent
6. **Break point**: agent must explicitly call `showPortrait` (or `showSceneImage` / `showItemArt`) with that URL to actually render
7. If agent does, `GameChatMessages.renderDisplayTool` → `ImageCard` renders inline

The pipeline is whole. The bridge between step 6 and step 7 is manual — and that's the entire integration story for imagegen.

### Per-tool status

| Tool                    | Implementation                                               | Backend                             | Output                                                            | MCP orphan? | Working?                    |
| ----------------------- | ------------------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------- | ----------- | --------------------------- |
| `generate_portrait`     | `packages/tools/src/imagegen/generate-portrait.ts:95-238`    | pixelgen HTTP                       | `{ requestId, prompt, quality, entityType, entityId, imageUrl? }` | yes         | yes (via web/Anthropic SDK) |
| `generate_scene_image`  | `packages/tools/src/imagegen/generate-scene-image.ts:90-216` | pixelgen HTTP                       | `{ requestId, prompt, quality, imageUrl? }`                       | yes         | yes                         |
| `generate_item_art`     | `packages/tools/src/imagegen/generate-item-art.ts`           | pixelgen HTTP                       | same shape                                                        | yes         | yes                         |
| `generate_world_images` | `packages/tools/src/imagegen/generate-world-images.ts`       | (batch mode, unclear from one read) | (varies)                                                          | yes         | unverified                  |

---

## Part 3: Integration punch list

Ordered by leverage. Scope: S = ≤30 min, M = a few hours, L = days.

### 1. Register imagegen tools with the MCP server (S)

5-line addition to `packages/mcp-server/src/tools/index.ts` `allTools` array. Currently MCP clients (Claude Desktop, etc.) can't see the four imagegen tools — only the web `/api/chat` route can. Unblocks all future MCP-driven imagegen.

### 2. Auto-render images after `generate_*` (M)

The headline integration. Two approaches:

- **A. Composite client tools** — define `showGeneratedPortrait` etc. that combine generation + display in one call. Agent calls one tool, image gets generated AND shown.
- **B. Generic auto-display** — modify `GameChatMessages` to detect `generate_*` tool output (which already returns `imageUrl`) and auto-render `ImageCard` directly, no `show*` call required.

Option B is cleaner — drop the manual `show*` step entirely for image content. Option A leaves the existing display tool flexibility intact for non-generated images.

Recommendation: **B**, with the `show*` tools kept for cases where the agent wants to display a pre-existing image (e.g., a previously-generated portrait being re-shown in a new scene).

### 3. Wire `HPBar` into `attack` / `apply_damage` output (M)

New display tool `showHPChange { characterId, oldHp, newHp, max, damaged|healed }`. On `attack` / `apply_damage` results, extract HP delta and emit. Animates inline in chat.

### 4. Inline `TurnOrderDisplay` on `roll_initiative` (S)

New `showTurnOrder` display tool. Agent (or auto-trigger off `roll_initiative` result) emits it after combat init. Compact card showing initiative order in chat.

### 5. `OutcomeBadge` inline on test/attack outcomes (S)

`OutcomeBadge` already exists. Render it inside or alongside `TestOutcomeCard` / `AttackResultCard` for snappier visual punctuation.

### 6. Sync `SituationPanel` with `tick_clock` events (M)

`showClockTick` already renders inline; the side-panel `SituationPanel` doesn't update. Either subscribe `SituationPanel` to the same event stream or have it read directly from `GameStateContext` so visible state stays consistent.

### 7. `ConditionBadge` on condition application (S)

Display tool `showConditionApplied { characterName, condition, duration }`. Render inline alongside the persistent badges in `CharacterCard`.

### 8. Tune imagegen prompt templates (L, separable)

Templates live at `packages/tools/src/imagegen/templates/`. Quality tuning, style consistency, world-aesthetic alignment. Doesn't block the wiring work above; can run in parallel.

### 9. Clean up the duplicate panel rendering (M)

`ArtifactPanel` and `ScenePanel` parse `UIMessage[]` to find images, duplicating what `GameChatMessages` already does. Once #2 is in place, decide: keep these panels as side-by-side reinforcement (bigger images, persistent across messages), or remove and rely solely on inline chat rendering. My read: keep `ArtifactPanel` as a "current scene" persistent display, remove `ScenePanel`'s parsing logic and have it consume the same source-of-truth as `ArtifactPanel`.

### 10. `GMMovesSuggestion` panel wiring (L)

Component exists but unwired. Decide trigger surface: tool-call-driven (like the others), or event-bus-driven from game state changes (failed roll → suggest a move). Defer until the higher-leverage items land.

---

## Recommended execution order

1. **#1** (MCP register) — 5-min unblock
2. **#2** (auto-render images, option B) — biggest UX gain, headline feature
3. **#3, #4, #5** in parallel — combat + outcome feedback animations
4. **#9** — dedupe scene/artifact panels once #2 lands
5. **#6, #7** — minor visual polish
6. **#8** — prompt tuning, doable any time once #2 is in
7. **#10** — defer until the rest works

Items 1–5 are the minimum viable "the chat feels alive" set. Probably one or two PRs.
