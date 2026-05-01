# App Overhaul Analysis

Analysis of current architecture vs. target vision for the storytelling platform.

## Target Vision Summary

**Core Concept**: 16-bit retro storytelling platform powered by deterministic game engine + AI

**Modes**:

- **Solo** (priority): Human player + AI party members simulating real players
- **Multiplayer**: Jackbox-style couch RPG with GM + shared view + player devices

**Key Principles**:

1. Menu-driven flow (not chat-driven)
2. Agent drives UI via interrupts, not conversational back-and-forth
3. GM triggers actions → engine handles mechanics automatically
4. Multiple interrupt patterns for player coordination
5. Generated images for scenes, portraits, items
6. **Dual-screen experience** even in solo mode

---

## Dual-Screen Architecture

Even solo players use two screens - this is core to the design.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           LARGE SCREEN (TV/Monitor)                         │
│                         Shared View / GM View                               │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                                                                       │   │
│  │   ┌─────────────────────────────────────────────────────────────┐   │   │
│  │   │                    SCENE IMAGE                               │   │   │
│  │   │              (Generated via ImageGen)                        │   │   │
│  │   └─────────────────────────────────────────────────────────────┘   │   │
│  │                                                                       │   │
│  │   ┌─────────────────────────────────────────────────────────────┐   │   │
│  │   │                  NARRATIVE BOX                               │   │   │
│  │   │   "The ancient door creaks open, revealing a dimly lit      │   │   │
│  │   │    chamber filled with treasure and the sleeping dragon..."  │   │   │
│  │   └─────────────────────────────────────────────────────────────┘   │   │
│  │                                                                       │   │
│  │   ┌──────────────┐ ┌──────────────┐ ┌──────────────┐               │   │
│  │   │  PLAYER 1    │ │  PLAYER 2    │ │  PLAYER 3    │  Party        │   │
│  │   │  (Human)     │ │  (AI)        │ │  (AI)        │  Status       │   │
│  │   │  HP ████░░   │ │  HP ██████   │ │  HP ████░░   │               │   │
│  │   └──────────────┘ └──────────────┘ └──────────────┘               │   │
│  │                                                                       │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────┐
│   PHONE (Player View)   │
│                         │
│  ┌───────────────────┐  │
│  │   CHARACTER       │  │
│  │   ┌─────────────┐ │  │
│  │   │  Portrait   │ │  │
│  │   └─────────────┘ │  │
│  │   Kira Shadowmend │  │
│  │   HP ████░░ 24/40 │  │
│  │   Stress ██░░░░░  │  │
│  └───────────────────┘  │
│                         │
│  ┌───────────────────┐  │
│  │ [Inventory]       │  │
│  │ [Equipment]       │  │
│  │ [Quests]          │  │
│  │ [Party]           │  │
│  │ [Chat]            │  │
│  └───────────────────┘  │
│                         │
│  ┌───────────────────┐  │
│  │ What do you do?   │  │
│  │ ┌───────────────┐ │  │
│  │ │ [Attack]      │ │  │
│  │ │ [Sneak]       │ │  │
│  │ │ [Talk]        │ │  │
│  │ │ [__________]  │ │  │
│  │ └───────────────┘ │  │
│  └───────────────────┘  │
└─────────────────────────┘
```

### Screen Responsibilities

| Screen             | Content                                                           | Responsive                   |
| ------------------ | ----------------------------------------------------------------- | ---------------------------- |
| **Phone (Player)** | Character sheet, inventory, equipment, quests, action input, chat | Mobile-first, touch-friendly |
| **Large (Shared)** | Scene images, narrative text, party status, combat visualization  | Desktop/TV, visual focus     |
| **Large (GM)**     | All shared content + GM tools, NPC secrets, clock management      | Desktop, power user          |

### Routing Strategy

```
Phone Routes:
/player                     → Player device entry
/player/[sessionId]         → Player view for session
/player/[sessionId]/char    → Character details
/player/[sessionId]/inv     → Inventory management
/player/[sessionId]/quests  → Quest log
/player/[sessionId]/chat    → Chat channels

Large Screen Routes:
/shared/[sessionId]         → Shared view (TV)
/gm/[sessionId]             → GM view
/solo/[sessionId]           → Solo (both views on one screen)
```

### Solo Mode Layout

For solo on a single large screen, split the layout:

```
┌─────────────────────────────────────────────────────────────────┐
│                     SOLO SESSION                                 │
│  ┌─────────────┐  ┌─────────────────────────────┐  ┌─────────┐ │
│  │   PLAYER    │  │       SHARED VIEW           │  │  CHAT   │ │
│  │   (Phone    │  │  (Narrative + Scene Image)  │  │ Drawer  │ │
│  │   Emulator) │  │                             │  │         │ │
│  │             │  │                             │  │         │ │
│  │ [Portrait]  │  │  ┌─────────────────────┐   │  │ Party   │ │
│  │ HP ████     │  │  │   SCENE IMAGE       │   │  │ GM      │ │
│  │ Stress ██   │  │  └─────────────────────┘   │  │ Whisper │ │
│  │             │  │                             │  │         │ │
│  │ [Inventory] │  │  "The dragon stirs..."     │  │         │ │
│  │ [Equipment] │  │                             │  │         │ │
│  │ [Quests]    │  │  ┌─────────────────────┐   │  │         │ │
│  │             │  │  │ Action Suggestions  │   │  │         │ │
│  │ ┌─────────┐ │  │  │ [Attack] [Sneak]    │   │  │         │ │
│  │ │ Action  │ │  │  │ [____________]      │   │  │         │ │
│  │ │ Input   │ │  │  └─────────────────────┘   │  │         │ │
│  │ └─────────┘ │  │                             │  │         │ │
│  └─────────────┘  └─────────────────────────────┘  └─────────┘ │
└─────────────────────────────────────────────────────────────────┘
```

---

## Chat System (Separate from Game Flow)

Chat is for **player/GM communication**, not game mechanics.

### Channels

| Channel              | Participants | Purpose                     |
| -------------------- | ------------ | --------------------------- |
| `party`              | All players  | Coordination, OOC chat      |
| `gm`                 | GM → All     | Announcements, world info   |
| `whisper:{playerId}` | GM ↔ Player  | Private messages            |
| `ooc`                | All          | Out of character discussion |

### Implementation

Reference rogue-borg WebSocket chat pattern (user to provide).

Chat panel is collapsible, separate from main game stages.

---

## GlyphKit Design System Requirements

All UI must follow the mythx-theme design system:

### Core Patterns

| Pattern        | Requirement                                      |
| -------------- | ------------------------------------------------ |
| **Animations** | `steps(4, end)` timing - no smooth transitions   |
| **Grid**       | 8px base unit (`var(--grid-unit)`)               |
| **Colors**     | CSS variables only (no hardcoded hex)            |
| **Typography** | `var(--font-pixel)` for headers                  |
| **Navigation** | Keyboard-first (arrow keys, WASD, Enter, Escape) |
| **Touch**      | Phone views must be touch-friendly               |

### 5 Genre Themes

| Theme                    | Border Style         | Special Effects  |
| ------------------------ | -------------------- | ---------------- |
| Kingdom Quest (fantasy)  | Ornate double border | -                |
| Neon Terminal (scifi)    | Cyan glow            | Scanlines, CRT   |
| Alpha Complex (paranoia) | Clinical             | Clearance levels |
| Shadow Realm (horror)    | Gothic heavy         | Vignette         |
| Deep Dungeon             | Stone textured       | Torchlight       |

### Phone View Considerations

- Touch targets: Minimum 44x44px
- Single-column layouts
- Bottom navigation for primary actions
- Swipe gestures for menu navigation
- Portrait orientation primary

### Existing Canonical Screens (reusable)

- `InventoryScreen` - Item grid with keyboard nav
- `CharacterStatusScreen` - Full character sheet
- `PartyScreen` - Party member list
- `EquipmentScreen` - Equipment slot grid

---

## Current State Analysis

### What's Already Built (Strong Foundation)

| Component                  | Status   | Notes                                                        |
| -------------------------- | -------- | ------------------------------------------------------------ |
| **Stage System**           | COMPLETE | 6 stages: welcome, narrative, dialogue, media, roll, combat  |
| **View System**            | COMPLETE | SoloView, GMView, PlayerView, SharedView with role filtering |
| **Interrupt Forms**        | COMPLETE | 9 types covering actions, combat, rolls, confirmations, etc. |
| **Game Components**        | COMPLETE | HP bars, stress, clocks, dice, conditions, combat tracker    |
| **Game State Context**     | COMPLETE | Role-based filtering, character/combat/time management       |
| **Image Generation**       | COMPLETE | WebSocket-based with progress tracking, txt2img/img2img      |
| **Event Bus**              | COMPLETE | Pub/sub pattern for real-time sync                           |
| **CopilotKit Integration** | COMPLETE | useAgent, useCoAgent, state sync                             |
| **16-bit Theme**           | COMPLETE | Pixel fonts, retro styling, PixelWindow components           |
| **Inventory System**       | COMPLETE | 9 tools, itemized/narrative modes                            |
| **AI Player Tools**        | PARTIAL  | Tools exist in @mythxengine/tools, not wired to frontend     |

### What Needs Evolution

#### 1. Chat Interface → Interrupt-Driven Flow

**Current**:

```
User types in command bar → Chat message → Agent responds → Chat displays
```

**Target**:

```
Agent decides next action → Emits interrupt/stage change → UI updates →
User interacts via form/stage → Response routes to agent
```

**Files to Modify**:

- `apps/web/src/components/views/SoloView.tsx` - Remove chat dependency
- `apps/web/src/hooks/use-rpg-agent.ts` - Add event-driven triggers
- `packages/agents/src/graph/builder.ts` - Add interrupt emission nodes

#### 2. Single Player → Multi-Player Interrupt Patterns

**Current**: `InterruptContext` handles one interrupt at a time for one player

**Target Patterns**:
| Pattern | Description | Use Case |
|---------|-------------|----------|
| `SINGLE_PLAYER` | One specific player | "Kira, what do you do?" |
| `ALL_PLAYERS_SEQUENTIAL` | Each player in turn | Combat round |
| `ALL_PLAYERS_SIMULTANEOUS` | Everyone at once, process together | Voting, surprise rounds |
| `PLAYER_SUBSET` | Specific players | "Rogues, roll stealth" |
| `TIMED_DEFAULT` | With timeout + default action | Keep pace moving |

**Implementation**:

```typescript
interface MultiInterruptRequest {
  id: string;
  pattern: InterruptPattern;
  targetPlayerIds: string[]; // empty = all
  requests: Map<string, InterruptRequest>; // per-player requests
  timeoutMs?: number;
  defaultResponse?: unknown;
  onPartialComplete?: (responses: Map<string, unknown>) => void;
}
```

#### 3. AI Player Activation for Solo Mode

**Current**: AI player tools exist (`get_ai_player_context`, `submit_ai_player_action`) but disconnected

**Target**: In solo mode, AI party members auto-respond when:

- GM requests ALL_PLAYERS action
- Their turn in combat
- Asked directly by GM

**Flow**:

```
GM: "Everyone roll initiative"
→ Interrupt to human player (ROLL_TEST)
→ AI players auto-roll via ai-player subagent
→ Collect all results → Process together
```

#### 4. Engine-Driven Action Flows

**Current**: GM manually narrates every interaction

**Target**: GM triggers → Engine handles

```typescript
// Example: Shop interaction
GM calls: trigger_shop({ npcId: "merchant_bob", characterId: "kira" })

Engine automatically:
1. Sets stage to "dialogue" with merchant greeting
2. Shows shop inventory via "shop" stage (new)
3. Handles buy/sell via interrupt forms
4. Updates inventory/gold
5. Returns to narrative stage when done
```

**New Stage Types Needed**:

- `shop` - Buy/sell interface
- `rest` - Rest/recovery options
- `levelup` - Character advancement
- `map` - Location/travel selection
- `inventory` - Full inventory management

#### 5. Image Integration

**Current**: `useImageGen` hook exists but not agent-triggered

**Target**:

- Scene changes → Auto-generate scene image
- NPC introductions → Generate portrait
- Item discoveries → Generate item art
- Combat → Generate battle scene

**Implementation**: Add tool `generate_scene_image` that:

1. Calls image gen service
2. Emits MEDIA_READY event
3. Frontend displays in MediaStage

---

## Alignment Opportunities

### Already Aligned

1. **16-bit Aesthetic** - Complete theme system, pixel fonts, retro UI
2. **Stage-Based Display** - MainStage + 6 stage types ready
3. **Interrupt System** - Forms exist, just need multi-player expansion
4. **Role-Based Views** - SoloView/GMView/PlayerView/SharedView
5. **Event-Driven Updates** - Event bus + CopilotKit state sync
6. **Deterministic Engine** - Seeded RNG, pure functions, reproducible

### Partial Alignment (Needs Wiring)

1. **AI Party Members** - Tools exist, need frontend integration
2. **Image Generation** - Hook exists, need agent integration
3. **Dialogue Stage** - Exists, need NPC data flow from world pack
4. **Combat Stage** - Exists, need interrupt flow polish

### New Development Needed

1. **Multi-Player Interrupt Coordinator**
2. **Shop/Rest/LevelUp Stages**
3. **Agent-Driven Stage Transitions** (not chat-driven)
4. **Voting/Simultaneous Action System**
5. **Mini-Game Framework**

---

## Information Architecture

### Current Routes

```
/                    → Home (MainMenu)
/play                → Multiplayer lobby
/solo/new            → Solo wizard
/solo/[sessionId]    → Solo gameplay
/generate            → World generation
/worlds              → World library
/world/[worldId]     → World detail
/dashboard           → User dashboard
```

### Target Routes

```
/                    → Home (MainMenu) - title screen, new game, continue, options
/play                → Multiplayer hub - host/join games
/solo/new            → Solo wizard (exists)
/solo/[sessionId]    → Solo gameplay (exists, needs evolution)
/generate            → World Forge (exists)
/worlds              → World Library (exists)
/world/[worldId]     → World Detail (exists)
/settings            → User settings/preferences
/blog                → Blog/updates
/docs                → Documentation/how-to-play
/about               → About the platform
```

### Layout Structure

```
GameMenuLayout (menus, library, settings)
├── MainMenu (/), WorldLibrary (/worlds), Settings (/settings)
└── Centered content, decorative frame

GameSessionLayout (gameplay)
├── Solo (/solo/[id]), Multiplayer (/world/[id]/session/[id])
└── SplitLayout: StatusRail | MainStage + CommandBar | GameLog
```

---

## Priority Implementation Order

### Phase 1: Agent-Driven Stage Control

1. Add stage transition tool to agent toolkit
2. Remove chat dependency from SoloView
3. Agent emits stage changes + content directly

### Phase 2: Multi-Player Interrupts

1. Extend InterruptContext for patterns
2. Add interrupt coordinator in agent
3. Wire AI player auto-response

### Phase 3: Engine-Driven Flows

1. Shop stage + tools
2. Rest/recovery flow
3. Automatic NPC dialogue from world pack

### Phase 4: Image Integration

1. Scene image generation on location change
2. Portrait generation for NPCs
3. Item art generation

### Phase 5: Polish & Mini-Games

1. Voting system
2. Mini-game framework
3. Simultaneous action resolution

---

## Key Files for Modification

### Frontend (apps/web/src/)

- `hooks/use-rpg-agent.ts` - Agent event handling
- `contexts/InterruptContext.tsx` - Multi-player patterns
- `contexts/StageContext.tsx` - Agent-driven transitions
- `components/views/SoloView.tsx` - Remove chat focus
- `components/stage/` - New stage types

### Agent (packages/agents/src/)

- `graph/builder.ts` - Interrupt emission
- `graph/state.ts` - Multi-interrupt state
- `rpg-deep-agent.ts` - Stage transition tools
- `subagents/ai-player.ts` - Solo mode integration

### Tools (packages/tools/src/)

- New `stage/` tools for transitions
- New `shop/` tools for commerce
- Image generation tool integration

---

## Questions to Resolve

1. **Command Bar**: Keep text input or replace entirely with action buttons?
2. **AI Player Visibility**: Show AI thinking/actions in real-time or batch?
3. **Pacing Control**: Fixed timing or GM-controlled pacing for multi-player?
4. **Save Points**: Auto-save or manual save system?
5. **Session Persistence**: Keep file-based or move to SQLite now?
