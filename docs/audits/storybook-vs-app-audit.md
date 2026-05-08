# Storybook ↔ App Audit

**Date:** 2026-05-07
**Method:** Cross-referenced every `*.stories.tsx` file under `stories/` against imports in `apps/web/src/`. For composite/showcase stories, traced the underlying components.

---

## Scope

Stories in `stories/3-Primitives/`, `stories/4-Game/`, `stories/5-Forms/`, `stories/6-Layouts/`, `stories/7-Screens/`, `stories/8-Views/`, `stories/9-Features/` and `stories/components/`.

Stories under `2-Foundation/` (theme + motion primitives) are intentionally docs-only and were excluded.

## Findings

### Real gaps — components that exist but aren't rendered anywhere

| Component       | Source                                           | Status                                                      |
| --------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| `ArtifactPanel` | `apps/web/src/components/game/ArtifactPanel.tsx` | **WIRED** in this PR — added as VISUAL tab in GameLogDrawer |

Rendered nowhere prior to this PR. The supporting `useArtifactState` hook + `useLocationScene` hook were both intact, the component had a story, but no view rendered it. Per project memory (scene-image strategy), it is the canonical home for persistent location images and recent dice/inventory artifacts.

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

The audit found one true unwired component (`ArtifactPanel`) and confirmed every other "looks unused" hit was actually a composite story compiling already-wired underlying components. The component-to-story coverage is good; the composites are useful as showcase / dev playgrounds and should stay.

## Recommendations

1. **`ArtifactPanel` wired in this PR** as the new `VISUAL` tab in `GameLogDrawer`. Surfaces persistent location images, portrait, recent dice rolls, and inventory changes — fulfilling the scene-image strategy where pack-bundled location images live in a persistent panel and on-demand narrative scenes stay inline.
2. **Composite stories should stay.** They function as design-vocabulary documentation and wiring playgrounds.
3. **Future audits**: re-run when adding new `stories/4-Game/` or `stories/9-Features/` entries; the grep-then-trace methodology used here works well and could be scripted.
