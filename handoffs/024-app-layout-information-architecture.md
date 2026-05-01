# Handoff: App Layout & Information Architecture

**Date**: 2026-02-03
**Handoff Number**: 024

---

## Overview/Summary

Comprehensive documentation of the RPG MCP web application's user flow, information architecture, and layout system. This handoff serves as a reference for understanding how users navigate through the app, what screens exist, and how the component/layout system is structured.

## Background/Context

- The app uses a retro 16-bit RPG aesthetic with pixel fonts, CRT effects, and classic game UI patterns
- Next.js App Router with `(frontend)` route group for game screens
- Payload CMS admin at `(payload)` route group
- Multiple view modes: Solo, Multiplayer (GM/Player/Shared)
- World generation pipeline that creates playable content via AI

---

## App Information Architecture

```
/                         Landing Page (Title Screen)
├── /play                 Multiplayer Lobby
│   ├── Quick Join (code input)
│   ├── Available Games list
│   └── Quick Actions → /solo/new, /generate, /worlds
│
├── /worlds               World Library
│   └── /world/[worldId]  World Detail Page
│       ├── New Session button
│       └── Previous Sessions list
│           └── /world/[worldId]/session/[sessionId]  Multiplayer Session
│
├── /generate             World Forge (AI generation)
│   └── → redirects to /world/[worldId] on completion
│
├── /solo/new             Solo Wizard (4-step)
│   └── /solo/[sessionId] Solo Play Session
│
├── /dashboard            Player Status Screen
│
└── /admin                Payload CMS (admin only)
```

---

## User Flows

### 1. Landing Page (`/`)

**Layout**: `GameMenuLayout` with ornate frame + vignette effect

```
┌─────────────────────────────────┐
│          RPG MCP                │
│      ═══════════════            │
│                                 │
│       > PLAY                    │
│         WORLDS                  │
│         GENERATE                │
│         ADMIN (if admin)        │
│                                 │
│                      v0.1.0     │
└─────────────────────────────────┘
```

**Menu Options**:
| Option | Route | Description |
|--------|-------|-------------|
| PLAY | `/play` | Multiplayer lobby |
| WORLDS | `/worlds` | World library browser |
| GENERATE | `/generate` | Create new world via AI |
| ADMIN | `/admin` | Payload CMS (admin only) |

**Key Files**:

- `apps/web/src/app/(frontend)/page.tsx` - Server component
- `apps/web/src/app/(frontend)/HomeClient.tsx` - Menu logic

---

### 2. Play Hub (`/play`)

**Layout**: `GameMenuLayout` with simple frame

```
┌─────────────────────────────────┐
│ MULTIPLAYER LOBBY         MENU  │
├─────────────────────────────────┤
│ QUICK JOIN: [____-____]         │
│                                 │
│ ┌──────────┬──────────┬───────┐ │
│ │ Solo     │ Create   │Browse │ │
│ │ Adventure│ World    │Worlds │ │
│ └──────────┴──────────┴───────┘ │
│                                 │
│ AVAILABLE GAMES                 │
│ ├─ Dragon's Lair (2/4) [JOIN]   │
│ └─ Castle Siege (1/4)  [JOIN]   │
│                                 │
│ YOUR SESSIONS                   │
│ └─ Recent paused sessions...    │
└─────────────────────────────────┘
```

**Sections**:

- **Quick Join**: Enter session code to join existing game
- **Quick Actions**: Cards linking to Solo, Generate, Worlds
- **Available Games**: Active multiplayer sessions
- **Your Sessions**: User's paused sessions

**Key Files**:

- `apps/web/src/app/(frontend)/play/page.tsx`
- `apps/web/src/app/(frontend)/play/Client.tsx`

---

### 3. Solo Wizard (`/solo/new`)

**Layout**: `GameViewport` 4:3 aspect ratio with scanlines

**4-Step Wizard Flow**:

1. **Choose World** - Select from available world packs
2. **Select Class** - Choose character archetype
3. **Name Character** - Enter character name
4. **Configure Party** - Optional AI companions

```
┌─────────────────────────────────┐
│ NEW SOLO ADVENTURE          ←   │
│ [1]━━━[2]━━━[3]━━━[4]           │
├─────────────────────────────────┤
│ CHOOSE WORLD                    │
│ ┌─────────────────────────────┐ │
│ │ ○ Eldoria                   │ │
│ │ ● Cyberpunk Megacity        │ │
│ │ ○ Cosmic Horror             │ │
│ └─────────────────────────────┘ │
├─────────────────────────────────┤
│ [← Back]            [Next →]    │
└─────────────────────────────────┘
```

**On Submit**: Creates session via API → redirects to `/solo/[sessionId]`

**Key Files**:

- `apps/web/src/app/(frontend)/solo/new/page.tsx`
- `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx`
- `apps/web/src/components/solo-wizard/` - Wizard step components

---

### 4. Solo Play Session (`/solo/[sessionId]`)

**Layout**: `GameSessionLayout` with `SplitLayout`

```
┌────────────────┬──────────────────────────┬─────────┐
│  STATUS RAIL   │       MAIN STAGE         │GAME LOG │
│ ┌────────────┐ │ ┌──────────────────────┐ │ (drawer)│
│ │ CHARACTER  │ │ │   NarrativeStage /   │ │         │
│ │ HP ████░░  │ │ │   DialogueStage /    │ │ History │
│ │ Stress ░░  │ │ │   CombatStage        │ │         │
│ └────────────┘ │ └──────────────────────┘ │         │
│ ┌────────────┐ │ ┌──────────────────────┐ │         │
│ │ PARTY      │ │ │    COMMAND BAR       │ │         │
│ │ - Fighter  │ │ │ > What do you do?    │ │         │
│ └────────────┘ │ └──────────────────────┘ │         │
│ ┌────────────┐ │                          │         │
│ │ SITUATION  │ │                          │         │
│ │ Clocks...  │ │                          │         │
│ └────────────┘ │                          │         │
└────────────────┴──────────────────────────┴─────────┘
```

**Components**:
| Area | Content |
|------|---------|
| Status Rail (left) | Character card, AI party list, situation panel |
| Main Stage (center) | Dynamic content: narrative, dialogue, combat, media |
| Command Bar (bottom) | Text input + quick actions |
| Game Log Drawer (right) | Collapsible chat history |
| Interrupt Overlay | Modal forms (roll tests, combat actions, etc.) |

**Key Files**:

- `apps/web/src/app/(frontend)/solo/[sessionId]/page.tsx`
- `apps/web/src/app/(frontend)/solo/[sessionId]/Client.tsx`
- `apps/web/src/components/views/SoloView.tsx`

---

### 5. World Forge (`/generate`)

**Layout**: `GameMenuLayout` with ornate frame + vignette

```
┌─────────────────────────────────┐
│ WORLD FORGE               MENU  │
├─────────────────────────────────┤
│        Create a New World       │
│                                 │
│ WORLD DESCRIPTION               │
│ ┌─────────────────────────────┐ │
│ │ Describe your world...      │ │
│ └─────────────────────────────┘ │
│                                 │
│ QUICK IDEAS                     │
│ [Noir] [Cosmic Horror] [Steam]  │
│                                 │
│ FORGING PROGRESS (when active)  │
│ ████████░░░░░░░░ 45%            │
│ Generating monsters...          │
└─────────────────────────────────┘
```

**Flow**:

1. User enters world description or clicks suggestion
2. API creates pack ID, WebSocket connects for progress
3. Generation runs through phases (seed, archetypes, monsters, etc.)
4. On completion → redirects to `/world/[worldId]`

**Key Files**:

- `apps/web/src/app/(frontend)/generate/page.tsx`
- `apps/web/src/components/generate/` - Input, progress, badges

---

### 6. World Library (`/worlds`)

**Layout**: `GameMenuLayout` with simple frame

```
┌─────────────────────────────────┐
│ WORLDS                    MENU  │
├─────────────────────────────────┤
│ ┌─────────────────────────────┐ │
│ │ No worlds? [Create World]   │ │
│ └─────────────────────────────┘ │
│                                 │
│ [All] [Fantasy] [Sci-Fi] [...]  │
│                                 │
│ ┌─────────┐ ┌─────────┐ ┌─────┐ │
│ │Eldoria  │ │Cyberpunk│ │     │ │
│ │Fantasy  │ │Sci-Fi   │ │ ... │ │
│ └─────────┘ └─────────┘ └─────┘ │
└─────────────────────────────────┘
```

**Key Files**:

- `apps/web/src/app/(frontend)/worlds/page.tsx`
- `apps/web/src/app/(frontend)/worlds/WorldsClient.tsx`

---

### 7. World Detail (`/world/[worldId]`)

**Layout**: `GameMenuLayout` with simple frame + vignette

```
┌─────────────────────────────────┐
│ Home > World Name               │
├─────────────────────────────────┤
│ WORLD NAME                      │
│ Description...                  │
│                                 │
│ [▶ Start New Session]           │
│                                 │
│ PREVIOUS SESSIONS               │
│ ├─ Session 1 (Jan 15)           │
│ └─ Session 2 (Jan 20)           │
└─────────────────────────────────┘
```

**Actions**:

- **Start New Session**: Creates UUID → navigates to `/world/[worldId]/session/[sessionId]`
- **Session List**: Click to resume existing session

**Key Files**:

- `apps/web/src/app/(frontend)/world/[worldId]/page.tsx`

---

### 8. Multiplayer Session (`/world/[worldId]/session/[sessionId]`)

**Layout**: Uses `ViewRouter` to select view based on role

```
ViewRouter
├── viewRole="gm"     → GMView
├── viewRole="player" → PlayerView
└── viewRole="shared" → SharedView
```

**Key Files**:

- `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx`
- `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx`
- `apps/web/src/components/views/ViewRouter.tsx`

---

## View System

| View         | Role              | Purpose                                            |
| ------------ | ----------------- | -------------------------------------------------- |
| `SoloView`   | Solo player       | Full game interface with AI party support          |
| `GMView`     | Game Master       | Full control panel, all characters, world controls |
| `PlayerView` | Individual player | Single character focus, limited controls           |
| `SharedView` | Spectator/TV      | Narrative display + party overview                 |

---

## Layout Component Hierarchy

```
GameMenuLayout (menu screens)
├── GameViewport (viewport constraints)
│   └── ScreenFrame (scanlines, vignette)
│       └── Content (PixelWindows, etc.)

GameSessionLayout (gameplay screens)
├── Providers (GameState, EventBus, Stage, etc.)
│   └── GameViewport
│       └── ScreenFrame
│           └── SplitLayout
│               ├── Status Rail (left sidebar)
│               ├── Main Content (center)
│               │   ├── MainStage (dynamic)
│               │   └── CommandBar (bottom)
│               └── Drawer (right, collapsible)
```

### Layout Components

| Component           | Purpose                                                             |
| ------------------- | ------------------------------------------------------------------- |
| `GameMenuLayout`    | Menu screens - viewport constraints, frame variants, screen effects |
| `GameSessionLayout` | Active gameplay - providers, session context                        |
| `GameViewport`      | Retro CRT-style viewport with aspect ratio (4:3, 16:9)              |
| `SplitLayout`       | 3-column game screen (status rail, main, drawer)                    |
| `PixelWindow`       | Retro-style content containers with title bars                      |
| `ScreenFrame`       | Visual effects: scanlines, vignette                                 |

---

## Key Files and Documentation

| File                                                     | Purpose                                 |
| -------------------------------------------------------- | --------------------------------------- |
| `apps/web/src/app/(frontend)/layout.tsx`                 | Frontend layout with settings providers |
| `apps/web/src/app/(frontend)/page.tsx`                   | Landing page (title screen)             |
| `apps/web/src/app/(frontend)/HomeClient.tsx`             | Main menu logic                         |
| `apps/web/src/app/(frontend)/play/Client.tsx`            | Multiplayer lobby                       |
| `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx` | Solo wizard                             |
| `apps/web/src/app/(frontend)/generate/page.tsx`          | World generation                        |
| `apps/web/src/components/views/SoloView.tsx`             | Solo gameplay view                      |
| `apps/web/src/components/views/ViewRouter.tsx`           | Role-based view selection               |
| `apps/web/src/components/layouts/GameMenuLayout.tsx`     | Menu screen layout                      |
| `apps/web/src/components/layouts/GameSessionLayout.tsx`  | Gameplay layout                         |
| `apps/web/src/components/layouts/SplitLayout.tsx`        | 3-column layout                         |
| `apps/web/src/components/layouts/GameViewport.tsx`       | Viewport constraints                    |

---

## Storybook Coverage

Component stories are organized in `stories/` directory:

| Category     | Components                                                           |
| ------------ | -------------------------------------------------------------------- |
| 2-Foundation | Motion (Buttons, Cards, Cursors), Theme (ColorPalette, GenreEffects) |
| 3-Primitives | Badge, Button, Card, Icon, Input, Label, Select, etc.                |
| 4-Game       | Bars, Controls, Display (CharacterCard, DiceDisplay, etc.), Windows  |
| 5-Forms      | CombatActionForm, RollTestForm, SettingsOverlay, etc.                |
| 6-Layouts    | GameMenuLayout, GameSessionLayout, SplitLayout                       |
| 7-Screens    | CombatHUD, DialogueScreen, NarrativeScreen, etc.                     |
| 8-Views      | GMView, PlayerView, SharedView, SoloView, ViewRouter                 |
| 9-Features   | Dashboard, PlayHub, SoloWizard, WorldGeneration, WorldLibrary        |

---

## Navigation Patterns

### Primary Navigation

- **Title Screen Menu**: Keyboard-navigable (arrows/W-S), visual cursor
- **Header Nav**: Links to MENU, STATUS, WORLDS on interior screens
- **Breadcrumbs**: On world detail pages

### Transitions

- Menu options specify `transitionStyle`: "scanline", "wipe", "fade"
- Uses `@mythxengine/mythx-theme/motion` for pixel-stepped animations

### State Persistence

- Sessions stored in file system (`data/<session-id>.session.json`)
- World packs in `data/worlds/<pack-id>.world.json`
- WebSocket for real-time updates during generation and gameplay

---

## Open Questions/Considerations

- Dashboard page (`/dashboard`) exists but client implementation needs review
- Role assignment flow for multiplayer (how does user become GM vs player?)
- Session code generation and join flow not fully wired
- Mobile responsiveness considerations for retro viewport constraints

---

## Next Steps

1. **Review ViewRouter role assignment** - How does the app determine if user is GM/player?
2. **Wire up session join flow** - Quick Join code input → session lookup → role assignment
3. **Test multiplayer session flow** - GM creates session → players join → gameplay
4. **Mobile considerations** - Test viewport constraints on smaller screens
5. **Add missing Storybook coverage** - Dashboard components, join flow
