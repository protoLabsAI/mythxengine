# Design Audit + IA Rework — Phase 0 Survey

**Status:** survey + proposal. No code yet. Output of audit task #29; scopes
the rework into focused PRs.

**Trigger:** the world-browser is the primary working surface but it gets
~40% of the viewport because it's nested inside the SoloView/GameLoop
chrome (CRT bezel + page-poster header + "Start New Session" hero). Same
chrome wraps every route regardless of what the user is actually doing.

**Goal:** layout chrome that matches the user's current phase, a coherent
design system, and Storybook coverage of every primary view so we can
validate visually before shipping.

---

## Current state

### Routes (15)

| Route                                      | Layout chrome wrapping it                                    |
| ------------------------------------------ | ------------------------------------------------------------ |
| `/`                                        | `SoloView` chrome                                            |
| `/dashboard`                               | `GameMenuLayout`                                             |
| `/worlds`                                  | `WorldsClient` (custom)                                      |
| `/world/[worldId]`                         | `GameMenuLayout > GameViewport > ScreenFrame > WorldBrowser` |
| `/world/[worldId]/session/[sessionId]`     | `GameSessionLayout`                                          |
| `/solo/new`                                | wizard chrome                                                |
| `/solo/[sessionId]`                        | `SoloView` chrome                                            |
| `/multiplayer/new`, `/lobby/[id]`, `/join` | multiplayer chrome (deferred per memory)                     |
| `/play`                                    | play hub                                                     |
| `/chat`                                    | bare chat                                                    |
| `/generate`                                | generate page chrome                                         |
| `/image-gen`, `/test/imagegen`             | dev tools                                                    |

The world-pack CRUD surface (the audit work that just landed) is at
`/world/[worldId]` — wrapped in the _play-time_ `GameMenuLayout >
GameViewport > ScreenFrame` chrome that's optimized for in-session HUD,
not for an editorial workspace. That's the root of the current pain.

### Chrome components

`apps/web/src/components/layouts/`:

- `ScreenFrame` — the CRT/bezel decoration; great for game session, expensive everywhere else
- `GameViewport` — sized container that lives inside `ScreenFrame`
- `GameMenuLayout` — title-card poster header + viewport (the "huge title eats half the screen" pattern)
- `GameSessionLayout` — split-pane game session
- `PageHeader` — used by the poster pattern
- `PWATitleBar` — desktop window chrome
- `SplitLayout` — generic two-column

`apps/web/src/components/views/`:

- `SoloView`, `GameLoopView` — full-screen session views
- `PlayerView`, `SharedView`, `SoloSessionContent` — multiplayer pieces (deferred)

### Component library (post world-pack audit)

- `components/game/` — 33 game-state UI pieces (HudBar, CharacterBar, CombatStatus, ScenePanel, ArtifactPanel, etc.)
- `components/game-events/` — 12 chat-renderable cards (DiceRollCard, ImageCard, etc.)
- `components/inventory/` — 7 inventory pieces (ItemGrid, EquipmentSlotGrid, etc.)
- `components/world-browser/` — the world-pack CRUD surface (WorldBrowser + 10 specialized SourcebookPages + EntityEditor + ImageActions + EntityLink + EntityRenderErrorBoundary)
- `components/world-library/` — pack list (WorldCard, CreateWorldDialog, WorldCardActions, filters)
- `components/solo-wizard/` — pre-pack flows (ArchetypePortrait, etc.)
- `components/play-hub/`, `components/multiplayer/`, `components/menu/`, `components/nav/`, `components/stage/`, `components/chat/`, `components/imagegen/`, `components/interrupts/`, `components/generate/`, `components/settings/`, `components/fantasy/` (PixelWindow), `components/ui/`

### Design tokens

`packages/mythx-theme/src/config/`:

- `pixel-tokens.ts` — typography sizes, font families
- `color-scales.ts` — color palette ramps
- `theme-config.ts` — surface/foreground/accent CSS variables

Existing docs: `docs/dev/design-system.md` (419 lines), `docs/dev/theme-tokens.md`
(261 lines). Both predate the world-pack work — need refresh.

### Storybook coverage

Repo-root `stories/` has **112 stories** across 9 buckets:

- `1-Docs` — MDX (DesignDecisions, DesignPrinciples, GettingStarted, ScreenLayouts, Tokens)
- `2-Foundation` — Motion, Theme
- `3-Primitives` — Button, Card, Input, Icon, Select, Tabs, etc.
- `4-Game` — Bars, Chat, Controls, Display, Events, Party
- `5-Forms` — CombatActionForm, PlayerActionForm, AIConfigSettings, etc.
- `6-Layouts` — GameMenuLayout, GameSessionLayout, GameViewport, SplitLayout
- `7-Screens` — CombatHUD, DialogueScreen, ShopScreen
- `8-Views` — SoloView, GMView, PlayerView, SharedView, ChatPage
- `9-Features` — ImageGen, PlayHub, SoloWizard, WorldGeneration, WorldLibrary

**Coverage gap:** The world-pack CRUD surface that just shipped (24 audit
tasks worth of work) has **zero stories** — no WorldBrowser, no
EntityEditor, no specialized SourcebookPages, no EntityImageActions. The
Storybook stops at `WorldLibrary` (the pack list) and never enters the
pack itself.

---

## The "phases" model

The current chrome treats every route the same way. But the user is
doing very different things at each phase, and the chrome should match.

| Phase             | What the user is doing                                                               | Chrome should optimize for                                                  |
| ----------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **Hub**           | Picking a world, joining a session, navigating top-level                             | Discoverability, hero presentation OK                                       |
| **Generate**      | Wizard-driven world-pack creation, watching progress                                 | Step indicator, status streaming, full screen                               |
| **Browse / edit** | Reading + editing world-pack content, managing entities, generating/uploading images | Editorial density — TOC + content area, full viewport, no decorative bezels |
| **Session prep**  | Picking party, configuring participants, choosing play mode                          | Form-dense, pre-flight checklist                                            |
| **Play**          | In-session HUD, chat, dice, scene image, character bar                               | The current SoloView/CRT chrome — earned                                    |
| **GM**            | Reviewing situations/leads/clocks live, advancing time, GMing                        | Same as Play but with an extra hidden-info layer                            |

The world-pack audit shipped Browse / Edit functionality but it's
rendering inside Play chrome. That's the immediate mismatch in your
screenshot.

---

## Proposed information architecture

### Top-level navigation

```
Hub (/)
├── Worlds (/worlds)              [phase: Hub]
│   └── World (/world/[id])       [phase: Browse / Edit]
│       └── Session (/session/[id])  [phase: Play / GM]
├── Generate (/generate)          [phase: Generate]
└── Settings, Dev tools           [phase: Hub-utility]
```

### Layout chrome per phase

| Phase         | Chrome                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------ |
| Hub           | `HubLayout` — top nav, breadcrumb, content fills viewport                                                    |
| Generate      | `WizardLayout` — step indicator strip, content fills viewport                                                |
| Browse / Edit | `WorkspaceLayout` — thin top bar (title + actions) + full-height content; **no CRT bezel, no poster header** |
| Play / GM     | `SessionLayout` (current SoloView/GameSession chrome) — bezel, HUD, character bar, etc.                      |

The screenshot's pain point becomes one route swap: `/world/[id]` moves
from `GameMenuLayout` to a new `WorkspaceLayout`, and the world-browser
takes the full viewport.

---

## Punch list

Ordered by leverage. Each is a focused PR.

### P0 — fix the workspace layout (the current pain)

1. **`WorkspaceLayout` chrome** — thin top bar (breadcrumb + primary actions) + full-height content slot. No CRT, no poster.
2. **Migrate `/world/[worldId]`** off `GameMenuLayout > GameViewport > ScreenFrame`, onto `WorkspaceLayout`. WorldBrowser fills the viewport. "Start New Session" becomes a button in the top bar.
3. **Storybook story for `/world/[worldId]`** — render WorldBrowser at full viewport with mock data so we never regress this layout silently.

### P1 — Storybook reorg + coverage for the audit surface

4. **Audit existing 112 stories** — what's stale, what's unused, what no longer matches the components.
5. **Reorganize buckets to mirror the phases model** — `1-Docs / 2-Tokens / 3-Primitives / 4-Patterns / 5-Components / 6-Chrome / 7-Routes`. The current `4-Game` / `8-Views` / `9-Features` split overlaps confusingly.
6. **Add stories for the world-pack CRUD surface** (zero coverage today):
   - `WorldBrowser` (TOC + page area, with manifest mock)
   - All 10 specialized `SourcebookPages` (one story per type, ideally with edge-case fixtures: empty entity, full entity, malformed entity)
   - `EntityEditor` (modal, with schema-aware widgets)
   - `EntityImageActions`
   - `EntityLink` cross-entity navigation

### P2 — design system refresh

7. **Theme tokens audit** — surface variants (workspace vs session), typography density (the workspace needs tighter line-height than the session HUD), spacing scale review.
8. **Component classification doc** — for each of the ~80 components, tag by phase fit. Surfaces overlap (CharacterBar vs PartyPanel) and tells us what to consolidate.
9. **PixelWindow vs flat surface decision** — the bezeled `PixelWindow` is great in session HUD context, expensive in workspace context. Decide: dual surface variants, or restrict PixelWindow to session phase.

### P3 — IA followups

10. **Top-level nav** — currently routes leak into each other (`/dashboard` vs `/worlds` vs `/play`). Consolidate to the IA above.
11. **Session prep layout** — currently bolted onto wherever the user lands. Give it its own `SessionPrepLayout`.
12. **Multiplayer chrome** — formally archived (memory says it's deferred indefinitely); leave the routes, mark them clearly as deferred, do not block other work on them.

---

## Out of scope (for this audit)

- Mobile / PWA layout — addressable after the desktop chrome is right
- Animation polish — the design tokens already cover this; not a structural problem
- Theming variants (light/dark per phase) — defer until P2 token audit names the right axes
- Full multiplayer revival — explicitly deferred per project memory

---

## Next step

Land **P0** as the next leg of work — three focused PRs:

1. `feat(layouts): WorkspaceLayout chrome`
2. `feat(world): migrate /world/[id] to WorkspaceLayout`
3. `chore(stories): WorldBrowser at full viewport`

That fixes the immediate pain and gives Storybook an anchor for the
world-pack CRUD surface. Then P1 (Storybook reorg + coverage) becomes
its own multi-PR audit, then P2 / P3.
