# Storybook ↔ App Audit

**Date:** 2026-05-07
**Method:** Cross-referenced every `*.stories.tsx` file under `stories/` against imports in `apps/web/src/`. For composite/showcase stories, traced the underlying components.

---

## Scope

Stories in `stories/3-Primitives/`, `stories/4-Game/`, `stories/5-Forms/`, `stories/6-Layouts/`, `stories/7-Screens/`, `stories/8-Views/`, `stories/9-Features/` and `stories/components/`.

Stories under `2-Foundation/` (theme + motion primitives) are intentionally docs-only and were excluded.

## Findings

### Real gaps — components that exist but aren't rendered anywhere

| Component       | Source                                           | Status                                                              |
| --------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| `ArtifactPanel` | `apps/web/src/components/game/ArtifactPanel.tsx` | Component is dead. Hook (`useArtifactState`) is dead. Story exists. |

The original ArtifactPanel design parked persistent location images and recent dice/inventory artifacts in a side-panel surface. **That direction was rejected** (see [feedback_inline_artifacts.md](../../.claude/feedback_inline_artifacts.md)): visuals belong inline in chat alongside narrative, never in a separate side panel or drawer tab.

The component and its supporting hook can be deleted in a follow-up. The pieces it tried to surface are already inline:

- **Location images** — wired in this PR by enriching `LocationChangeCard` to fetch the pack-bundled scene image when `set_party_location` fires. The image renders inline above the location-name banner, so the player sees "where they are" as part of the chat flow when they get there.
- **Portrait** — already inline via `showPortrait` → `ImageCard`.
- **Recent dice rolls** — already inline via `roll_test` → `TestOutcomeCard` and `showDiceRoll` → `DiceRollCard`.
- **Recent inventory changes** — already inline via `buy_item` / `sell_item` / `take_rest` → `InventoryChangeCard` / `RestResultCard`.

### Composite / showcase-only stories (intentionally not "wired")

These stories don't represent missing components — they assemble already-wired components into showcase compositions or document a design vocabulary:

- `4-Game/Bars/StatusBars` — composite of HPBar + StressBar
- `5-Forms/DisplaySettings` — composite of settings form pieces
- `5-Forms/SessionSettings` — uses `SessionTab` (wired in 6 places)
- `5-Forms/SettingsHotkey` — uses `SettingsHotkeyProvider` (wired in 8 places)
- `7-Screens/CombatHUD`, `DialogueScreen`, `ShopScreen` — full-screen layout showcases that compose wired components
- `8-Views/GMView` — composes wired view pieces
- `9-Features/Chat/AgentToolCatalog` — showcase of all event cards
- `9-Features/SoloWizard/SoloWizard`, `ArchetypeSelection` — composes wired wizard step components
- `9-Features/WorldEditor/EntityPages` — composes the entity-page components (each wired separately)
- `9-Features/WorldGeneration/GenerateInput`, `GenerationProgress`, `SuggestionBadges` — composes wired generate/\* components

### Underlying components verified wired

Reviewed every "looks unused at first glance" composite to confirm each underlying component has at least one non-story import:

- `PixelUserMessage` / `PixelAssistantMessage` — wired via `@/components/chat` barrel → `NarrativeChat`, `ChatPageClient`
- `SessionTab` — 6 refs
- `SettingsHotkeyProvider` — 8 refs
- `ArchetypeCard` (solo wizard) — 6 refs
- `ArchetypePage` / `NPCPage` / `LocationPage` (world browser) — 7-8 refs each
- `GenerateInput` / `GenerationProgress` / `SuggestionBadges` — 4 refs each
- `DialogueStage` / `ShopStage` — 6-7 refs each

All accounted for.

## Conclusion

The audit found one truly orphaned component (`ArtifactPanel`) and confirmed every other "looks unused" hit was a composite story compiling already-wired components. The component-to-story coverage is good; the composites are useful as showcase / dev playgrounds and should stay.

## Wiring shipped in this PR

- **`LocationChangeCard` enriched** with optional `worldPackId` + `locationId` props. When both are passed, the card pulls the pack-bundled scene image via `useLocationScene` and renders it inline above the location-name banner. `set_party_location` now feeds those props through the chat dispatcher (`renderServerDisplayTool`), which reads `worldPackId` from `useGameState`. Players see the location image inline as part of the chat flow when they enter a place — same surface as narrative prose, no side-panel context switch.

## Recommendations

1. **Delete `ArtifactPanel` + `useArtifactState`** in a follow-up. The directional decision is made; the dead code remains as drift risk.
2. **Composite stories should stay.** They function as design-vocabulary documentation and wiring playgrounds.
3. **Future audits**: re-run when adding new `stories/4-Game/` or `stories/9-Features/` entries; the grep-then-trace methodology used here works well and could be scripted.
