# Site Information Architecture

Routes, page designs, and navigation structure for the MythxEngine web application.

## Overview

The site serves multiple user journeys: world creators, GMs running games, players in sessions, and readers learning about TTRPGs.

---

## Primary Sections

| Route | Section | Purpose |
|-------|---------|---------|
| `/` | **Home** | Landing page, feature overview, CTA |
| `/generate` | **Generate** | World generation wizard |
| `/play` | **Play Hub** | Session browser, quick join |
| `/play/[sessionId]` | **Game Session** | Multiplayer game (GM/Player/Shared) |
| `/solo/[sessionId]` | **Solo Mode** | Player + AI (GM + AI players) |
| `/docs` | **Documentation** | Engine docs, GM guides, API reference |
| `/blog` | **Blog** | TTRPG articles, tips, updates |
| `/worlds` | **World Library** | Browse/import world packs |
| `/dashboard` | **Dashboard** | My sessions, my worlds, history |

## Additional Sections

| Route | Section | Purpose |
|-------|---------|---------|
| `/characters` | **Character Manager** | Create, manage, export characters |
| `/tools` | **GM Tools** | Standalone tools (dice roller, NPC generator, encounter builder) |
| `/community` | **Community** | Shared worlds, user content |
| `/settings` | **Settings** | User preferences, theme, notifications |
| `/about` | **About** | Team, mission, open source info |

---

## Route Structure

```
apps/web/src/app/
├── (frontend)/                      # Public-facing routes
│   ├── page.tsx                     # / - Landing
│   ├── generate/
│   │   └── page.tsx                 # /generate - World gen wizard
│   ├── play/
│   │   ├── page.tsx                 # /play - Session hub
│   │   └── [sessionId]/
│   │       └── page.tsx             # /play/[sessionId] - Multiplayer
│   ├── solo/
│   │   └── [sessionId]/
│   │       └── page.tsx             # /solo/[sessionId] - Solo mode
│   ├── worlds/
│   │   ├── page.tsx                 # /worlds - World browser
│   │   └── [worldId]/
│   │       └── page.tsx             # /worlds/[worldId] - World detail
│   ├── docs/
│   │   ├── page.tsx                 # /docs - Docs landing
│   │   ├── engine/                  # Engine documentation
│   │   ├── gm-guide/                # GM guides and tools
│   │   └── api/                     # API reference
│   ├── blog/
│   │   ├── page.tsx                 # /blog - Blog listing
│   │   └── [slug]/
│   │       └── page.tsx             # /blog/[slug] - Blog post
│   ├── characters/
│   │   ├── page.tsx                 # /characters - My characters
│   │   └── [characterId]/
│   │       └── page.tsx             # /characters/[id] - Character sheet
│   ├── tools/
│   │   └── page.tsx                 # /tools - Standalone GM tools
│   └── dashboard/
│       └── page.tsx                 # /dashboard - User dashboard
├── (auth)/                          # Auth routes
│   ├── login/
│   └── register/
└── api/                             # API routes
```

---

## Page Designs

### Home (/)

- Hero with game preview
- Feature highlights (Generate, Play, Solo)
- Quick start CTA
- Recent blog posts

### Generate (/generate)

- Step wizard for world generation
- Genre selection
- Customization options
- Preview and export

### Play Hub (/play)

- Active sessions list
- Quick join with code
- Create new session
- Recent sessions

### Game Session (/play/[sessionId])

- ViewRouter (GM/Player/Shared)
- Full engine overhaul integration
- Real-time multiplayer
- AI Control Modes for each participant

### Solo Mode (/solo/[sessionId])

- Player view only (no GM/Shared toggle)
- AI GM controls game
- AI party members
- Simplified UI focused on player actions

### Docs (/docs)

- Engine overview
- GM Guides (running games, pacing, encounters)
- API reference (for integrators)
- World pack creation guide

### Blog (/blog)

- TTRPG articles
- System updates
- Tips and techniques
- Community spotlights

### World Library (/worlds)

- Browse world packs
- Filter by genre/theme
- Import into session
- Community submissions

### Dashboard (/dashboard)

- My active sessions
- My worlds
- My characters
- Session history
- Quick resume

---

## Navigation Hierarchy

```
Primary Nav:
├── Home
├── Play
│   ├── Play Hub
│   ├── Join Session
│   └── Solo Mode
├── Create
│   ├── Generate World
│   └── Characters
├── Library
│   ├── Worlds
│   └── Community
├── Learn
│   ├── Docs
│   └── Blog
└── Dashboard
```

---

## User Journeys

### New Player
1. Home → Play Hub → Join with code → Player View

### GM Starting Session
1. Home → Generate → Create session → GM View

### Solo Player
1. Home → Solo Mode → Create character → Solo View

### World Creator
1. Home → Generate → Customize → Export to Library

### Reader
1. Home → Blog/Docs → Browse content

---

## In Scope vs Out of Scope

### In Scope (This Phase)
- Game session integration (ViewRouter, outcome panel, GM tools)
- Solo mode
- Play hub (session browser)
- Dashboard (my sessions/worlds)
- Basic landing page

### Out of Scope (Later)
- Full docs system
- Community/sharing features
- Character manager
- Standalone tools page
