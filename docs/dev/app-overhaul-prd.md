# MythxEngine App Overhaul PRD

**Version**: 1.0
**Date**: 2026-02-04
**Status**: Draft

---

## Specification

### Vision

A 16-bit retro storytelling platform powered by a deterministic game engine, AI, and nostalgia. Players experience tabletop RPG adventures through a dual-screen interface reminiscent of classic console RPGs, with AI handling the complexity that makes traditional TTRPGs inaccessible to casual players.

### Product Goals

1. **Solo Mode**: Single player + AI party members that simulate real players
2. **Multiplayer Mode**: Jackbox-style couch RPG with shared TV + phone controllers
3. **Accessibility**: Make TTRPG mechanics approachable for impatient/new players
4. **Nostalgia**: 16-bit aesthetic with modern AI capabilities

### Target Users

| User Type | Description | Primary Device |
|-----------|-------------|----------------|
| Solo Player | Wants TTRPG experience without scheduling/group | Desktop + Phone |
| Party Host | Hosts game night, acts as GM with AI assistance | Desktop/TV |
| Party Player | Joins friend's game, controls their character | Phone |
| Spectator | Watches shared screen during game night | TV |

### Success Metrics

- Solo session completion rate > 70%
- Average session length > 30 minutes
- Player return rate within 7 days > 40%
- Multiplayer session start success rate > 90%

---

## Pseudocode

### System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           MYTHXENGINE PLATFORM                          │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                         │
│  ┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐    │
│  │   PHONE VIEW    │    │   SHARED VIEW   │    │    GM VIEW      │    │
│  │   (Player)      │    │   (TV/Monitor)  │    │   (Host)        │    │
│  │                 │    │                 │    │                 │    │
│  │ • Character     │    │ • Scene Image   │    │ • All Shared    │    │
│  │ • Inventory     │◄──►│ • Narrative     │◄──►│ • GM Tools      │    │
│  │ • Actions       │    │ • Party Status  │    │ • Secrets       │    │
│  │ • Chat          │    │ • Combat        │    │ • Clocks        │    │
│  └────────┬────────┘    └────────┬────────┘    └────────┬────────┘    │
│           │                      │                      │              │
│           └──────────────────────┼──────────────────────┘              │
│                                  │                                      │
│                    ┌─────────────▼─────────────┐                       │
│                    │      SESSION STATE        │                       │
│                    │   (WebSocket + Events)    │                       │
│                    └─────────────┬─────────────┘                       │
│                                  │                                      │
│           ┌──────────────────────┼──────────────────────┐              │
│           │                      │                      │              │
│  ┌────────▼────────┐    ┌───────▼────────┐    ┌───────▼────────┐     │
│  │   GM AGENT      │    │  GAME ENGINE   │    │   AI PLAYERS   │     │
│  │   (Coordinator) │───►│  (Deterministic)│◄───│   (Subagent)   │     │
│  │                 │    │                 │    │                 │     │
│  │ • Story         │    │ • Dice/RNG      │    │ • Simulate     │     │
│  │ • Interrupts    │    │ • Combat        │    │   real players │     │
│  │ • Stage Control │    │ • Inventory     │    │ • Auto-respond │     │
│  └─────────────────┘    └─────────────────┘    └─────────────────┘    │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
```

### Core Flow: Solo Mode

```
SOLO_SESSION_FLOW:

  1. INITIALIZATION
     player selects world_pack
     player creates/selects character
     player configures AI party members
     system creates session with player + AI characters
     system displays WELCOME stage on shared view
     system displays CHARACTER screen on phone view

  2. GAMEPLAY_LOOP
     REPEAT:
       gm_agent decides next_action based on context

       IF next_action.type == "NARRATE":
         set shared_stage to "narrative" with text
         trigger image_generation for scene
         display scene_image when ready

       IF next_action.type == "REQUEST_PLAYER_INPUT":
         determine interrupt_pattern:
           - SINGLE_PLAYER: target specific player
           - ALL_SIMULTANEOUS: all players at once
           - ALL_SEQUENTIAL: one at a time

         FOR EACH target_player IN interrupt.targets:
           IF player.type == "human":
             send interrupt_form to phone_view
             await player_response OR timeout
           ELSE IF player.type == "ai":
             invoke ai_player_subagent
             get ai_response automatically

         collect all_responses
         process through game_engine
         emit result_events

       IF next_action.type == "DIALOGUE":
         set shared_stage to "dialogue" with npc_data
         send dialogue_options to phone_view
         await player_selection

       IF next_action.type == "COMBAT":
         set shared_stage to "combat"
         run combat_loop with turn-based interrupts

       IF next_action.type == "SHOP":
         set shared_stage to "shop"
         engine handles transaction_flow via interrupts

     UNTIL session_end OR player_quit
```

### Interrupt Patterns

```
INTERRUPT_SYSTEM:

  patterns:
    SINGLE_PLAYER:
      description: "One specific player responds"
      use_cases:
        - "Kira, what do you do?"
        - Individual skill check
        - Personal dialogue choice
      flow:
        send_to player_id
        await response
        return single_response

    ALL_SIMULTANEOUS:
      description: "All players respond at once, process together"
      use_cases:
        - Voting on party decision
        - Surprise round actions
        - Initiative rolls
      flow:
        send_to all_players (parallel)
        collect responses (with timeout + defaults)
        process batch_response
        return aggregated_result

    ALL_SEQUENTIAL:
      description: "Each player responds in turn order"
      use_cases:
        - Combat rounds
        - Ordered skill challenges
      flow:
        FOR player IN turn_order:
          send_to player
          await response
          process_immediately OR queue
        return ordered_results

    PLAYER_SUBSET:
      description: "Specific players respond"
      use_cases:
        - "Rogues, roll stealth"
        - Class-specific choices
      flow:
        filter players by criteria
        send_to filtered_list
        await/collect responses
        return subset_responses

    TIMED_WITH_DEFAULT:
      description: "Response required within time limit"
      use_cases:
        - Keep pace moving in multiplayer
        - Pressure decisions
      flow:
        send_to target(s) with timeout_ms
        IF response received:
          return response
        ELSE:
          return default_action
```

### Stage System

```
STAGES:

  welcome:
    content: title, subtitle, prompt
    displays_on: shared_view
    triggers: session_start, major_transitions

  narrative:
    content: text, location, mood
    displays_on: shared_view
    triggers: scene_descriptions, outcomes
    integrates: image_generation for scene_art

  dialogue:
    content: npc_id, npc_portrait, text, response_options
    displays_on: shared_view (conversation), phone_view (choices)
    triggers: npc_interactions, important_decisions

  media:
    content: image_url, caption
    displays_on: shared_view
    triggers: scene_reveals, item_discoveries

  roll:
    content: expression, results, outcome
    displays_on: shared_view (dramatic), phone_view (personal)
    triggers: skill_tests, attacks

  combat:
    content: combatants, turn_order, status
    displays_on: shared_view
    triggers: combat_start

  shop:
    content: merchant_npc, inventory, player_gold
    displays_on: shared_view (items), phone_view (transaction)
    triggers: merchant_interaction
    NEW_STAGE

  rest:
    content: rest_type, recovery_options, time_cost
    displays_on: phone_view
    triggers: rest_action
    NEW_STAGE

  levelup:
    content: xp_gained, options, stat_changes
    displays_on: phone_view
    triggers: level_threshold
    NEW_STAGE

  map:
    content: locations, current_position, travel_options
    displays_on: shared_view
    triggers: travel_decision
    NEW_STAGE
```

---

## Architecture

### Dual-Screen Design

```
PHONE VIEW (Player Device)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
┌─────────────────────────┐
│      CHARACTER          │  ← Portrait, Name, Class
│   ┌─────────────────┐   │
│   │    [Portrait]   │   │
│   └─────────────────┘   │
│   HP ████████░░ 45/60   │
│   Stress ██░░░░░░░ 2/9  │
├─────────────────────────┤
│  [Inventory] [Equipment]│  ← Quick access tabs
│  [Quests]    [Party]    │
│  [Chat]      [Settings] │
├─────────────────────────┤
│                         │
│  ┌─────────────────┐    │  ← Context-aware action area
│  │ What do you do? │    │
│  ├─────────────────┤    │
│  │ ○ Attack        │    │  ← AI-suggested actions
│  │ ○ Sneak past    │    │
│  │ ○ Negotiate     │    │
│  ├─────────────────┤    │
│  │ [_____________] │    │  ← Free text input
│  │      [Submit]   │    │
│  └─────────────────┘    │
│                         │
└─────────────────────────┘

Design Requirements:
- Touch targets: 44x44px minimum
- Single-column layout
- Bottom-anchored action input
- Portrait orientation
- Swipe navigation between tabs
```

```
SHARED VIEW (TV/Monitor)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│   ┌─────────────────────────────────────────────────────────┐   │
│   │                                                         │   │
│   │                    SCENE IMAGE                          │   │
│   │              (Generated via ImageGen)                   │   │
│   │                                                         │   │
│   │                    [1280x720]                           │   │
│   │                                                         │   │
│   └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│   ┌─────────────────────────────────────────────────────────┐   │
│   │                    NARRATIVE BOX                        │   │
│   │                                                         │   │
│   │   "The ancient door creaks open, revealing a dimly      │   │
│   │    lit chamber. Dust motes dance in the torchlight      │   │
│   │    as the sleeping dragon's chest rises and falls..."   │   │
│   │                                                         │   │
│   └─────────────────────────────────────────────────────────┘   │
│                                                                 │
│   ┌───────────────┐ ┌───────────────┐ ┌───────────────┐        │
│   │   PLAYER 1    │ │   PLAYER 2    │ │   PLAYER 3    │        │
│   │   Kira (You)  │ │   Thane (AI)  │ │   Lyra (AI)   │        │
│   │   ████████░░  │ │   ██████████  │ │   ████░░░░░░  │        │
│   │   Rogue       │ │   Warrior     │ │   Mage        │        │
│   └───────────────┘ └───────────────┘ └───────────────┘        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘

Design Requirements:
- Landscape orientation
- Large, readable text (viewing distance)
- Cinematic scene images
- Party status always visible
- No interactive elements (controlled via phones)
```

```
SOLO VIEW (Desktop - Combined)
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
┌─────────────────────────────────────────────────────────────────────┐
│                         SOLO SESSION                                 │
│  ┌─────────────┐  ┌─────────────────────────────────┐  ┌─────────┐ │
│  │   PLAYER    │  │         SHARED VIEW             │  │  CHAT   │ │
│  │   PANEL     │  │                                 │  │ DRAWER  │ │
│  │  (Phone-    │  │  ┌─────────────────────────┐   │  │         │ │
│  │   style)    │  │  │     SCENE IMAGE         │   │  │ [Party] │ │
│  │             │  │  │                         │   │  │ [GM]    │ │
│  │ ┌─────────┐ │  │  └─────────────────────────┘   │  │ [OOC]   │ │
│  │ │Portrait │ │  │                                 │  │         │ │
│  │ └─────────┘ │  │  ┌─────────────────────────┐   │  │ ─────── │ │
│  │ HP ████░░   │  │  │   NARRATIVE TEXT        │   │  │         │ │
│  │ Stress ██   │  │  │   "The dragon stirs..." │   │  │ Messages│ │
│  │             │  │  └─────────────────────────┘   │  │ here... │ │
│  │ [Inventory] │  │                                 │  │         │ │
│  │ [Equipment] │  │  ┌─ PARTY STATUS ───────────┐  │  │         │ │
│  │ [Quests]    │  │  │ Kira ██░░ Thane ████ ... │  │  │         │ │
│  │             │  │  └──────────────────────────┘  │  │         │ │
│  │ ┌─────────┐ │  │                                 │  │         │ │
│  │ │ Action  │ │  │  ┌─ ACTIONS ────────────────┐  │  │         │ │
│  │ │ Input   │ │  │  │ [Attack] [Sneak] [Talk]  │  │  │         │ │
│  │ │ [____]  │ │  │  │ [________________________]│  │  │         │ │
│  │ └─────────┘ │  │  └──────────────────────────┘  │  │         │ │
│  └─────────────┘  └─────────────────────────────────┘  └─────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

### Route Structure

```
ROUTES:

Public Pages:
  /                       → Landing / Main Menu
  /blog                   → Blog / Updates
  /docs                   → Documentation / How to Play
  /about                  → About the Platform

Authenticated Pages:
  /dashboard              → User Dashboard (saved games, settings)
  /settings               → User Preferences
  /worlds                 → World Library Browser
  /world/[worldId]        → World Detail View
  /generate               → World Forge (generation)

Game Sessions:
  /solo/new               → Solo Session Wizard
  /solo/[sessionId]       → Solo Gameplay (combined view)

  /play                   → Multiplayer Hub (host/join)
  /play/host              → Host New Game
  /play/join              → Join with Code

  /player/[sessionId]     → Phone Player View
  /player/[sessionId]/inv → Inventory Screen
  /player/[sessionId]/char→ Character Screen
  /player/[sessionId]/chat→ Chat Channels

  /shared/[sessionId]     → Shared TV View
  /gm/[sessionId]         → GM Control View
```

### Component Hierarchy

```
COMPONENTS:

Views (top-level layout containers):
  ├── SoloView           → Combined phone + shared for desktop
  ├── PlayerView         → Phone-optimized player interface
  ├── SharedView         → TV/monitor passive display
  └── GMView             → Host control panel

Layouts:
  ├── GameMenuLayout     → Menu screens (home, library, settings)
  ├── GameSessionLayout  → Active gameplay wrapper
  └── SplitLayout        → Three-column game layout

Stages (main content area):
  ├── WelcomeStage       → Title/intro display
  ├── NarrativeStage     → Text + scene image
  ├── DialogueStage      → NPC conversation
  ├── MediaStage         → Image/video display
  ├── RollStage          → Dice roll visualization
  ├── CombatStage        → Combat tracker
  ├── ShopStage          → [NEW] Buy/sell interface
  ├── RestStage          → [NEW] Recovery options
  ├── LevelUpStage       → [NEW] Character advancement
  └── MapStage           → [NEW] Travel/location

Phone Screens (reusable):
  ├── CharacterStatusScreen
  ├── InventoryScreen
  ├── EquipmentScreen
  ├── PartyScreen
  ├── QuestScreen        → [NEW]
  └── ChatScreen         → [NEW]

Interrupts (player input forms):
  ├── PlayerActionForm
  ├── CombatActionForm
  ├── RollTestForm
  ├── ConfirmationForm
  ├── SelectionForm
  ├── FreeTextForm
  ├── PushRollForm
  ├── ResistConsequenceForm
  └── PositionEffectForm
```

---

## Refinement

### GlyphKit Design System Compliance

All components MUST follow mythx-theme patterns:

| Requirement | Implementation |
|-------------|----------------|
| Animations | `steps(4, end)` timing via PixelMotion |
| Grid | 8px base unit (`var(--grid-unit)`) |
| Colors | CSS variables only (no hardcoded hex) |
| Typography | `var(--font-pixel)` for headers |
| Navigation | Keyboard-first + touch support |
| Themes | Support all 5 genre themes |

### Genre Themes

| Theme | Genre | Visual Style |
|-------|-------|--------------|
| Kingdom Quest | Fantasy | Ornate double borders |
| Neon Terminal | Sci-Fi | Cyan glow, scanlines, CRT |
| Alpha Complex | Paranoia | Clinical, clearance levels |
| Shadow Realm | Horror | Gothic heavy, vignette |
| Deep Dungeon | Dungeon Crawl | Stone textured, torchlight |

### Mobile-First Patterns

```
PHONE_VIEW_REQUIREMENTS:

Layout:
  - Single column, full-width
  - Bottom-anchored navigation
  - Pull-to-refresh where applicable
  - Swipe gestures for tab navigation

Touch Targets:
  - Minimum 44x44px tap areas
  - 8px minimum spacing between targets
  - Visual feedback on press (scale 0.95)

Typography:
  - Body text: 16px minimum
  - Headers: var(--font-pixel)
  - High contrast (WCAG AA)

Performance:
  - Lazy load images
  - Virtualized lists for inventory
  - Debounced input handlers
```

### Chat System Design

```
CHAT_CHANNELS:

party:
  participants: all_players
  purpose: coordination, banter, OOC
  visibility: all_players

gm:
  participants: gm → all_players
  purpose: announcements, world info
  visibility: all_players

whisper/{playerId}:
  participants: gm ↔ specific_player
  purpose: private information, secrets
  visibility: gm + target_player

ooc:
  participants: all
  purpose: out-of-character discussion
  visibility: all

IMPLEMENTATION:
  - WebSocket connection per session
  - Message format: { channel, sender, content, timestamp }
  - Unread indicators per channel
  - Typing indicators for active channels
  - Reference: rogue-borg WebSocket patterns
```

---

## Completion

### Implementation Phases

```
PHASE 1: Agent-Driven Stage Control
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: HIGH
Duration: 1-2 weeks

Goals:
  - Remove chat-as-primary-interface pattern
  - Agent emits stage transitions directly
  - Stage changes drive UI, not message flow

Tasks:
  □ Add set_stage tool to GM agent
  □ Add stage transition events to event bus
  □ Update SoloView to not require chat for progress
  □ Wire stage context to agent events
  □ Test: Complete scene without typing in chat

Files:
  - packages/agents/src/rpg-deep-agent.ts
  - packages/tools/src/stage/ (new)
  - apps/web/src/contexts/StageContext.tsx
  - apps/web/src/components/views/SoloView.tsx


PHASE 2: Multi-Player Interrupts + AI Party
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: HIGH
Duration: 2-3 weeks

Goals:
  - Support all interrupt patterns
  - AI party members auto-respond in solo mode
  - Timeout + default handling

Tasks:
  □ Extend InterruptContext for patterns
  □ Add InterruptCoordinator in agent
  □ Wire ai-player subagent for auto-response
  □ Add timeout/default mechanism
  □ Test: Group initiative roll with AI + human

Files:
  - apps/web/src/contexts/InterruptContext.tsx
  - packages/agents/src/graph/builder.ts
  - packages/agents/src/subagents/ai-player.ts


PHASE 3: Engine-Driven Flows
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: MEDIUM
Duration: 2-3 weeks

Goals:
  - Shop/merchant flow automated
  - Rest/recovery flow automated
  - NPC dialogue from world pack

Tasks:
  □ Create ShopStage component
  □ Create shop tools (browse, buy, sell)
  □ Create RestStage component
  □ Create rest tools
  □ Wire NPC dialogue to world pack data

Files:
  - apps/web/src/components/stage/ShopStage.tsx (new)
  - apps/web/src/components/stage/RestStage.tsx (new)
  - packages/tools/src/shop/ (new)
  - packages/tools/src/rest/ (new)


PHASE 4: Image Integration
━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: MEDIUM
Duration: 1-2 weeks

Goals:
  - Auto-generate scene images on location change
  - NPC portraits on introduction
  - Item art on discovery

Tasks:
  □ Add generate_scene_image tool
  □ Wire location changes to image gen
  □ Add portrait generation for NPCs
  □ Display in MediaStage

Files:
  - packages/tools/src/imagegen/ (new)
  - apps/web/src/hooks/use-image-gen.ts (exists)


PHASE 5: Phone View + Dual Screen
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: HIGH (for multiplayer)
Duration: 2-3 weeks

Goals:
  - Dedicated phone routes
  - Session join flow
  - Real-time sync between screens

Tasks:
  □ Create /player/[sessionId] routes
  □ Mobile-optimize existing screens
  □ Add session join via code
  □ WebSocket sync for multi-device

Files:
  - apps/web/src/app/(frontend)/player/ (new)
  - apps/web/src/components/views/PlayerView.tsx


PHASE 6: Chat System
━━━━━━━━━━━━━━━━━━━━
Priority: LOW (social feature)
Duration: 1-2 weeks

Goals:
  - WebSocket chat channels
  - Party/GM/Whisper channels
  - Separate from game mechanics

Tasks:
  □ Implement WebSocket chat handler
  □ Create ChatScreen component
  □ Add channel switching UI
  □ Integrate into PlayerView drawer

Files:
  - apps/web/src/app/api/ws/ (new or extend)
  - apps/web/src/components/chat/ChatScreen.tsx (new)


PHASE 7: Polish + Mini-Games
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: LOW
Duration: Ongoing

Goals:
  - Voting system for party decisions
  - Mini-game framework
  - Simultaneous action resolution

Tasks:
  □ Create voting interrupt type
  □ Design mini-game stage pattern
  □ Add simultaneous action processing
```

### Open Questions

| Question | Options | Decision |
|----------|---------|----------|
| Save system | Auto-save vs manual | TBD |
| Session persistence | File-based vs SQLite | SQLite (per one-click-install) |
| Offline support | Required for desktop | Yes, via Electron |
| AI model for players | Same as GM vs smaller | Smaller (haiku) for speed |

### Dependencies

| Dependency | Status | Notes |
|------------|--------|-------|
| mythx-theme | Complete | Design system ready |
| Game engine | Complete | Deterministic, tested |
| Image generation | Complete | useImageGen hook exists |
| CopilotKit | Complete | Agent integration working |
| World packs | Complete | Generation + loading working |
| Inventory system | Complete | 9 tools, just merged |

### Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| WebSocket complexity | HIGH | Reference rogue-borg patterns |
| Mobile performance | MEDIUM | Virtualization, lazy loading |
| AI response latency | MEDIUM | Use haiku for AI players, stream |
| Multi-device sync | HIGH | Event sourcing, conflict resolution |

---

## Appendix

### Reference Files

| File | Purpose |
|------|---------|
| `docs/dev/langgraph/rpgagent-flow.md` | Agent architecture |
| `handoffs/021-glyphkit-completion-audit.md` | Design system status |
| `handoffs/024-app-layout-information-architecture.md` | Current layout docs |
| `projects/one-click-install/README.md` | Desktop distribution plan |
| `projects/unified-inventory-system.md` | Inventory implementation |

### Existing Assets

- 280+ UI components built
- 9 interrupt form types
- 6 stage types (+ 4 planned)
- 4 view types
- 5 genre themes
- Keyboard navigation system
- Image generation infrastructure
