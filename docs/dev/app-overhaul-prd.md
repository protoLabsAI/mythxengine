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

| User Type    | Description                                     | Primary Device  |
| ------------ | ----------------------------------------------- | --------------- |
| Solo Player  | Wants TTRPG experience without scheduling/group | Desktop + Phone |
| Party Host   | Hosts game night, acts as GM with AI assistance | Desktop/TV      |
| Party Player | Joins friend's game, controls their character   | Phone           |
| Spectator    | Watches shared screen during game night         | TV              |

### Success Metrics

- Solo session completion rate > 70%
- Average session length > 30 minutes
- Player return rate within 7 days > 40%
- Multiplayer session start success rate > 90%
- Demo to purchase conversion rate > 15%

---

## Distribution & Monetization

### Business Model

**Paid Desktop Application** - One-time purchase, self-hosted

| Aspect             | Details                                   |
| ------------------ | ----------------------------------------- |
| **Distribution**   | Tauri desktop app (~10MB, native webview) |
| **Pricing**        | One-time purchase (TBD - $20-50 range)    |
| **Data Ownership** | Users host locally, full data control     |
| **Updates**        | Free updates via Tauri updater            |
| **Platform**       | macOS, Windows, Linux                     |

### Self-Hosted Architecture

```
USER'S MACHINE (Tauri App)
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │              Next.js Standalone Server                   │   │
│  │                 (localhost:PORT)                         │   │
│  └─────────────────────────────────────────────────────────┘   │
│                            │                                    │
│           ┌────────────────┼────────────────┐                  │
│           ▼                ▼                ▼                  │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐            │
│  │   SQLite    │  │   Agents    │  │   Assets    │            │
│  │  (Local DB) │  │(In-Process) │  │  (Local)    │            │
│  └─────────────┘  └─────────────┘  └─────────────┘            │
│                                                                 │
│  Data stored in: ~/Library/Application Support/MythxEngine/    │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                            │
                            │ Local Network / QR Code
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                    PLAYER PHONES (Browser)                      │
│                                                                 │
│   Phone 1              Phone 2              Phone 3             │
│  ┌─────────┐          ┌─────────┐          ┌─────────┐         │
│  │ Player  │          │ Player  │          │ Player  │         │
│  │  View   │          │  View   │          │  View   │         │
│  │ (Web)   │          │ (Web)   │          │ (Web)   │         │
│  └─────────┘          └─────────┘          └─────────┘         │
│                                                                 │
│   Connect via: http://192.168.1.x:PORT/player/SESSION_ID       │
│   Or scan QR code displayed on host screen                      │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Session Sharing Flow

```
HOST STARTS SESSION:
  1. Host launches desktop app
  2. Host creates/loads session
  3. App generates session URL + QR code
  4. Host displays QR on shared screen OR shares link

PLAYER JOINS:
  1. Player scans QR code with phone camera
  2. Browser opens to /player/[sessionId]
  3. Player selects/creates character
  4. Player view syncs with session via WebSocket

SOLO WITH PHONE:
  1. Solo player starts session on desktop
  2. Clicks "Connect Phone" button
  3. QR code displays on screen
  4. Player scans with own phone
  5. Phone becomes dedicated player view
  6. Desktop shows shared view only
```

### QR Code Implementation

```
QR_CODE_SYSTEM:

Generation:
  - Encode: http://{local_ip}:{port}/player/{sessionId}?token={auth_token}
  - Display: QR component on SharedView and GMView
  - Refresh: Regenerate if IP changes

Security:
  - Short-lived auth tokens (session duration)
  - Same network requirement (local IP)
  - Optional PIN for session join

UI Placement:
  - Lobby screen: Large QR + join code
  - During game: Small QR in corner (expandable)
  - "Add Player" button shows full-screen QR
```

### Demo Experience

```
DEMO_PAGE:

Purpose:
  - Try before buy
  - No download required
  - Prebuilt world + scenario
  - Limited session length (15-30 min)

Route: /demo

Flow:
  1. Landing page explains demo
  2. User clicks "Try Demo"
  3. Prebuilt world loads (e.g., "The Dragon's Hoard")
  4. Pre-made character assigned
  5. AI party members join automatically
  6. Solo experience with training wheels
  7. Session ends with purchase CTA

Limitations:
  - Single prebuilt world
  - No save/continue
  - No world generation
  - No multiplayer
  - Time-limited session

Hosted:
  - Demo runs on our servers (not self-hosted)
  - Showcases full experience
  - Links to purchase/download
```

### Licensing & Membership Tiers

Reference: `projects/one-click-install/phase-5-licensing.md`

**License Provider**: Keygen.sh ($49-299/mo)

| Tier             | Price | Machine Limit | Features                                        |
| ---------------- | ----- | ------------- | ----------------------------------------------- |
| **Adventurer**   | $19   | 1 device      | Solo mode, 3 world slots, community worlds      |
| **Party Pack**   | $39   | 3 devices     | + Multiplayer, unlimited worlds, no ads         |
| **Guild Master** | $79   | 10 devices    | + Priority support, beta access, all future DLC |

**License Mechanics**:

- Offline window: 7 days before reconnect required
- Validation: On launch + periodic check (24hr)
- Device deactivation: Self-service via account portal
- Family sharing: Same household, shared library

**Upgrade Path**:

- Tier upgrades: Pay difference only
- Bulk licenses: Contact for 10+ seats (schools, game cafes)

### Advertising Model (Free Tier Consideration)

Potential free tier with ads to maximize reach:

| Placement          | Type                              | Frequency        |
| ------------------ | --------------------------------- | ---------------- |
| **Session Start**  | Interstitial (skippable after 5s) | Once per session |
| **Between Scenes** | Banner (bottom of shared view)    | Every 10 minutes |
| **World Browser**  | Sponsored worlds (marked)         | Top of list      |
| **Demo End**       | Full-screen CTA                   | Once             |

**Ad-Free Guarantee**:

- All paid tiers: Zero ads, ever
- No ads during gameplay interrupts
- No ads on phone/player view (disrupts UX)

**Ad Partners** (TBD):

- TTRPG publishers (D&D, Pathfinder)
- Dice/miniature shops
- Fantasy book publishers
- Gaming peripheral brands

**Revenue Split** (if community worlds):

- Creator: 70%
- Platform: 30%
- Ad revenue on free plays of creator worlds shared with creator

### Community Marketplace

**World & Character Shop** - Download community-created content

```
MARKETPLACE_ROUTES:

/shop                    → Marketplace home
/shop/worlds             → Browse world packs
/shop/worlds/[id]        → World detail + purchase
/shop/characters         → Browse character templates
/shop/characters/[id]    → Character detail + download
/shop/creators           → Creator profiles
/shop/creators/[id]      → Creator's content library
```

**Content Types**:

| Type                    | Description                                 | Pricing        |
| ----------------------- | ------------------------------------------- | -------------- |
| **World Packs**         | Complete worlds with NPCs, locations, items | Free / $1-10   |
| **Character Templates** | Pre-built characters with portraits         | Free / $0.50-3 |
| **Scenario Packs**      | Adventure modules for existing worlds       | Free / $2-5    |
| **Asset Packs**         | Portraits, scene images, item art           | Free / $1-5    |

**Creator Program**:

- Revenue split: 70% creator / 30% platform
- Minimum payout: $10
- Content review: Automated + manual for paid
- DMCA/copyright handling

**World Pack Format** ("Game Cartridges"):

```
WORLD_PACK_FILE:

Format: .mythx (JSON + assets archive)
Structure:
  mythx-pack/
  ├── manifest.json       # Metadata, version, dependencies
  ├── world.json          # World pack data
  ├── assets/
  │   ├── portraits/      # NPC/character portraits
  │   ├── scenes/         # Location scene images
  │   └── items/          # Item artwork
  └── thumbnail.png       # Cartridge cover art

Visual Display:
  ┌─────────────────────────┐
  │  ╔═══════════════════╗  │
  │  ║   [COVER ART]     ║  │
  │  ║                   ║  │
  │  ║  THE DRAGON'S     ║  │
  │  ║     HOARD         ║  │
  │  ║                   ║  │
  │  ╚═══════════════════╝  │
  │  ▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀  │  ← "Cartridge" edge
  │  MYTHXENGINE            │
  └─────────────────────────┘

UI Treatment:
  - Grid of cartridges in library
  - "Insert cartridge" animation on load
  - Cartridge art = world thumbnail
  - Wear/favorite badges on cartridge
```

**Import/Export**:

- Drag & drop .mythx files to import
- Export own worlds as .mythx
- Share via file or marketplace upload

### Self-Hosted Image Generation

**Optional Local ComfyUI** - For users with capable hardware

```
IMAGE_GEN_OPTIONS:

Cloud (Default):
  - Provider: Our hosted service
  - Cost: Included in license / pay-per-image for free tier
  - Speed: ~10-30s per image
  - Quality: Consistent, optimized models

Self-Hosted (Optional):
  - Provider: Local ComfyUI installation
  - Cost: User's electricity + hardware
  - Speed: Depends on GPU (2-60s)
  - Quality: User controls models/LoRAs

SETUP_FLOW:
  1. User has ComfyUI running locally
  2. Settings → Image Generation → "Use Local"
  3. Enter ComfyUI URL (default: http://localhost:8188)
  4. Test connection
  5. Select installed models/LoRAs
  6. All image gen routes to local

REQUIREMENTS:
  - NVIDIA GPU with 8GB+ VRAM (recommended)
  - ComfyUI installed and running
  - MythxEngine workflow installed
  - ~10GB disk for models

HYBRID MODE:
  - Use local for scene images (large, slower OK)
  - Use cloud for portraits (fast, consistent)
  - Fallback to cloud if local unavailable

BENEFITS:
  - No per-image costs
  - Custom models/styles
  - Offline capability
  - Privacy (images stay local)
```

### Marketing Pages

```
PUBLIC_ROUTES:

/                    → Landing page (hero, features, demo CTA)
/demo                → Try demo experience
/buy                 → Purchase page (links to Gumroad/LemonSqueezy)
/download            → Download links (after purchase)
/blog                → Updates, dev logs, world showcases
/docs                → How to play, setup guide, FAQ
/about               → About the platform, team
/shop                → Community marketplace
/shop/worlds         → World pack browser
/shop/characters     → Character template browser
```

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

| Requirement | Implementation                         |
| ----------- | -------------------------------------- |
| Animations  | `steps(4, end)` timing via PixelMotion |
| Grid        | 8px base unit (`var(--grid-unit)`)     |
| Colors      | CSS variables only (no hardcoded hex)  |
| Typography  | `var(--font-pixel)` for headers        |
| Navigation  | Keyboard-first + touch support         |
| Themes      | Support all 5 genre themes             |

### Genre Themes

| Theme         | Genre         | Visual Style               |
| ------------- | ------------- | -------------------------- |
| Kingdom Quest | Fantasy       | Ornate double borders      |
| Neon Terminal | Sci-Fi        | Cyan glow, scanlines, CRT  |
| Alpha Complex | Paranoia      | Clinical, clearance levels |
| Shadow Realm  | Horror        | Gothic heavy, vignette     |
| Deep Dungeon  | Dungeon Crawl | Stone textured, torchlight |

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


PHASE 7: QR Code + Session Sharing
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: HIGH (for multiplayer/dual-screen)
Duration: 1 week

Goals:
  - Generate session QR codes
  - Phone connects via QR scan
  - Local network discovery

Tasks:
  □ QR code generation component
  □ Session URL with auth token
  □ /player/[sessionId] join flow
  □ Network IP detection for local URLs
  □ "Connect Phone" flow for solo

Files:
  - apps/web/src/components/session/QRCodeDisplay.tsx (new)
  - apps/web/src/app/(frontend)/player/ (new routes)


PHASE 8: Demo Experience
━━━━━━━━━━━━━━━━━━━━━━━━
Priority: MEDIUM (for conversion)
Duration: 1-2 weeks

Goals:
  - Hosted demo on our servers
  - Prebuilt world + scenario
  - Time-limited session
  - Purchase CTA

Tasks:
  □ Create demo world pack ("The Dragon's Hoard")
  □ /demo route with limitations
  □ Pre-made character assignment
  □ Session time limit + end screen
  □ Purchase flow integration

Files:
  - apps/web/src/app/(frontend)/demo/ (new)
  - packages/worlds/src/demo-world.ts (new)


PHASE 9: Desktop Distribution
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Priority: HIGH (for launch)
Duration: 2-3 weeks

Goals:
  - Tauri wrapper working
  - SQLite persistence
  - In-process agents
  - Installer builds

Tasks:
  □ Complete apps/desktop setup
  □ SQLite migration (ref: one-click-install phase 1)
  □ In-process agent invocation (ref: phase 2)
  □ Tauri build pipeline (ref: phase 3-4)
  □ Licensing integration (ref: phase 5)

Files:
  - apps/desktop/ (per one-click-install project)


PHASE 10: Polish + Mini-Games
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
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

| Question             | Options               | Decision                       |
| -------------------- | --------------------- | ------------------------------ |
| Save system          | Auto-save vs manual   | TBD                            |
| Session persistence  | File-based vs SQLite  | SQLite (per one-click-install) |
| Offline support      | Required for desktop  | Yes, via Tauri                 |
| AI model for players | Same as GM vs smaller | Smaller (haiku) for speed      |

### Dependencies

| Dependency       | Status   | Notes                        |
| ---------------- | -------- | ---------------------------- |
| mythx-theme      | Complete | Design system ready          |
| Game engine      | Complete | Deterministic, tested        |
| Image generation | Complete | useImageGen hook exists      |
| CopilotKit       | Complete | Agent integration working    |
| World packs      | Complete | Generation + loading working |
| Inventory system | Complete | 9 tools, just merged         |

### Risks

| Risk                 | Impact | Mitigation                          |
| -------------------- | ------ | ----------------------------------- |
| WebSocket complexity | HIGH   | Reference rogue-borg patterns       |
| Mobile performance   | MEDIUM | Virtualization, lazy loading        |
| AI response latency  | MEDIUM | Use haiku for AI players, stream    |
| Multi-device sync    | HIGH   | Event sourcing, conflict resolution |

---

## Gaps & Considerations

### 1. Accessibility (CRITICAL)

**Currently Missing**: No accessibility strategy documented.

**Required**:

- Screen reader support (ARIA labels, focus management)
- Colorblind modes (already have 5 themes - add colorblind variants)
- Reduced motion support (exists in GlyphKit, needs enforcement)
- High contrast mode
- Font size scaling
- Keyboard-only navigation (exists, needs testing)
- Alt text for generated images

**Action**: Add accessibility requirements to each phase.

### 2. Audio/Sound System

**Currently Missing**: No audio mentioned at all.

**Required**:

- Background music (theme-specific, genre-appropriate)
- Sound effects (dice rolls, combat hits, menu navigation)
- Voice synthesis for narration (optional, AI TTS)
- Volume controls per category
- Mute/accessibility options
- Audio cues for visually impaired users

**Action**: Add audio phase or integrate into polish phase.

### 3. Tutorial/Onboarding

**Currently Missing**: First-run experience not defined.

**Required**:

- First-time user flow
- Interactive tutorial (part of demo world?)
- Contextual tooltips/hints
- "How to play" overlay
- Skip option for experienced users
- Tutorial completion tracking

**Action**: Define onboarding in demo phase or separate phase.

### 4. Error Handling & Offline Resilience

**Currently Missing**: Only "offline support: required" mentioned.

**Required**:

- Network failure recovery strategies
- Graceful degradation when AI unavailable
- Retry mechanisms with exponential backoff
- Offline caching strategy for world packs
- Sync conflict resolution for multi-device
- Clear error messages with recovery actions

**Action**: Add resilience requirements to each phase.

### 5. Backup/Restore & Data Migration

**Currently Missing**: User data protection strategy.

**Required**:

- Export/import saves (single file or folder)
- Cloud backup option (optional sync service)
- Migration tool for file-based → SQLite
- Cross-machine character/world transfer
- Version migration scripts
- Data validation on import

**Action**: Add to desktop distribution phase.

### 6. Security Model (Multiplayer)

**Currently Partial**: Auth tokens and same-network mentioned, needs expansion.

**Required**:

- Input validation/sanitization (XSS, injection prevention)
- Rate limiting on actions
- Anti-cheat considerations (client-side validation)
- Trust boundaries (server authoritative for game state)
- Session expiration handling
- Malicious world pack detection

**Action**: Add security review checkpoint before multiplayer launch.

### 7. Version Compatibility

**Currently Missing**: No compatibility strategy for world packs.

**Required**:

- Semantic versioning for engine + world pack format
- Compatibility matrix (which engine versions work with which packs)
- Automatic migration for older world packs
- Deprecation policy and warnings
- Backward compatibility window (e.g., 2 major versions)

**Action**: Define compatibility strategy in world pack format spec.

### 8. Performance Requirements

**Currently Missing**: No concrete targets.

**Required**:
| Metric | Target |
|--------|--------|
| Initial load (desktop) | < 5 seconds |
| Initial load (phone join) | < 3 seconds |
| Stage transition | < 200ms |
| AI response (human player) | < 5 seconds |
| AI response (AI player) | < 2 seconds |
| Image generation | < 30 seconds |
| Memory usage (desktop) | < 500MB |
| World pack size limit | < 50MB |

**Action**: Add performance budget, implement monitoring.

### 9. Content Moderation (Marketplace)

**Currently Missing**: No moderation strategy for community content.

**Required**:

- Community guidelines document
- Content rating system (age-appropriate tagging)
- Automated content scanning (text + images)
- User reporting mechanism
- Creator strike/ban system
- Appeal process
- DMCA/copyright handling procedure

**Action**: Define moderation before marketplace launch.

### 10. Legal/Compliance

**Currently Missing**: No legal strategy documented.

**Required**:

- Privacy policy (GDPR, CCPA compliant)
- Terms of service
- EULA for desktop application
- Creator content licensing terms
- Third-party license attribution
- Cookie consent (for web demo)
- Age verification/restrictions

**Action**: Legal review before public launch.

### 11. Analytics/Telemetry

**Currently Missing**: No tracking strategy.

**Required**:

- Crash reporting (Sentry or similar)
- Usage analytics (opt-in, privacy-respecting)
- Performance metrics collection
- Session completion tracking (for success metrics)
- A/B testing infrastructure
- User feedback mechanism

**Action**: Add analytics plan, ensure opt-in consent.

### 12. Localization (Future)

**Currently Deferred**: Not mentioned, likely post-launch.

**Future Consideration**:

- String externalization now (easier to translate later)
- RTL language support
- Number/date formatting
- Cultural content considerations

**Action**: Document string externalization pattern for contributors.

### 13. Support System

**Currently Missing**: No user support strategy.

**Required**:

- In-app bug reporting
- Knowledge base / FAQ
- Discord/community forum
- Email support for paid tiers
- Crash report submission
- Feature request tracking

**Action**: Add support infrastructure to launch checklist.

### 14. Testing Strategy

**Currently Partial**: Storybook/Vitest mentioned for components.

**Required**:

- E2E testing plan (Playwright)
- Multiplayer load testing
- Performance regression testing
- Cross-browser testing matrix
- Cross-platform testing (mac/win/linux)
- Accessibility audits (axe-core)

**Action**: Add testing requirements per phase.

### Gap Priority Summary

| Gap                      | Priority     | When to Address              |
| ------------------------ | ------------ | ---------------------------- |
| Accessibility            | **CRITICAL** | Phase 1-5 (ongoing)          |
| Error Handling           | **HIGH**     | Phase 1                      |
| Security Model           | **HIGH**     | Before Phase 5 (multiplayer) |
| Performance Requirements | **HIGH**     | Phase 1                      |
| Backup/Restore           | **HIGH**     | Phase 9 (desktop)            |
| Tutorial/Onboarding      | **MEDIUM**   | Phase 8 (demo)               |
| Content Moderation       | **MEDIUM**   | Before marketplace launch    |
| Legal/Compliance         | **MEDIUM**   | Before public launch         |
| Audio/Sound              | **MEDIUM**   | Phase 10 (polish)            |
| Version Compatibility    | **MEDIUM**   | Phase 9 (desktop)            |
| Analytics/Telemetry      | **LOW**      | Phase 8-9                    |
| Testing Strategy         | **LOW**      | Ongoing                      |
| Support System           | **LOW**      | Launch                       |
| Localization             | **DEFERRED** | Post-launch                  |

---

## Appendix

### Reference Files

| File                                                  | Purpose                   |
| ----------------------------------------------------- | ------------------------- |
| `docs/dev/langgraph/rpgagent-flow.md`                 | Agent architecture        |
| `handoffs/021-glyphkit-completion-audit.md`           | Design system status      |
| `handoffs/024-app-layout-information-architecture.md` | Current layout docs       |
| `projects/one-click-install/README.md`                | Desktop distribution plan |
| `projects/unified-inventory-system.md`                | Inventory implementation  |

### Existing Assets

- 280+ UI components built
- 9 interrupt form types
- 6 stage types (+ 4 planned)
- 4 view types
- 5 genre themes
- Keyboard navigation system
- Image generation infrastructure
