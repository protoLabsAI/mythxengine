> **ARCHIVED 2026-06-10** — Claude-Desktop-era `/play` MCP command flow. Superseded by the web play surfaces: `docs/play-loop.md` (chat path) and `docs/frame-loop-design.md` (frame loop pivot).

# RPG MCP: Play Command Flow Diagram

Complete flow from `/play` through world building to gameplay.

---

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              /play Command                                   │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         PHASE 1: Session Selection                           │
│                           list_sessions()                                    │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                    ┌─────────────────┴─────────────────┐
                    ▼                                   ▼
┌───────────────────────────────┐     ┌───────────────────────────────────────┐
│   PHASE 2a: Resume Session    │     │     PHASE 2b: New Game Setup          │
│   Load existing game state    │     │     World & Tone Selection            │
└───────────────────────────────┘     └───────────────────────────────────────┘
                    │                                   │
                    │                                   ▼
                    │                 ┌───────────────────────────────────────┐
                    │                 │   WORLD GENERATION (7 parallel tasks) │
                    │                 │   content-generator subagents         │
                    │                 └───────────────────────────────────────┘
                    │                                   │
                    │                                   ▼
                    │                 ┌───────────────────────────────────────┐
                    │                 │   PHASE 3: Character Creation         │
                    │                 │   Load archetypes from world pack     │
                    │                 └───────────────────────────────────────┘
                    │                                   │
                    │                                   ▼
                    │                 ┌───────────────────────────────────────┐
                    │                 │   PHASE 3b: Party Setup               │
                    │                 │   Create players, AI companions       │
                    │                 └───────────────────────────────────────┘
                    │                                   │
                    └─────────────────┬─────────────────┘
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         PHASE 4: Gameplay Loop                               │
│                    Scene → Action → Resolution → Repeat                      │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Phase 1: Session Selection

```
┌─────────────────────────────────────────────────────────────────┐
│                    PHASE 1: Session Selection                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │  list_sessions()       │
                 │  Check for saved games │
                 └────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
    ┌─────────────────┐             ┌─────────────────┐
    │ Sessions Exist  │             │  No Sessions    │
    └─────────────────┘             └─────────────────┘
              │                               │
              ▼                               │
    ┌─────────────────────────┐               │
    │   AskUserQuestion       │               │
    │   - Resume: Session A   │               │
    │   - Resume: Session B   │               │
    │   - Start New Game      │               │
    └─────────────────────────┘               │
              │                               │
    ┌─────────┴─────────┐                     │
    ▼                   ▼                     ▼
┌────────┐        ┌──────────────────────────────┐
│ Resume │        │       Start New Game         │
│ Game   │        │       (Phase 2b)             │
└────────┘        └──────────────────────────────┘
    │
    ▼
Phase 2a
```

---

## Phase 2a: Resume Existing Session

```
┌─────────────────────────────────────────────────────────────────┐
│                 PHASE 2a: Resume Existing Session                │
└─────────────────────────────────────────────────────────────────┘
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│  get_session()   │ │   get_time()     │ │ list_characters()│
│  Load metadata   │ │   Current time   │ │   Party status   │
└──────────────────┘ └──────────────────┘ └──────────────────┘
          │                   │                   │
          └───────────────────┼───────────────────┘
                              ▼
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ list_players()   │ │load_world_pack() │ │  search_notes()  │
│ Player setup     │ │ Get archetypes   │ │  Find tone tag   │
└──────────────────┘ └──────────────────┘ └──────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │  Summarize state for   │
                 │  player (where we      │
                 │  left off)             │
                 └────────────────────────┘
                              │
                              ▼
                      ┌──────────────┐
                      │   Phase 4:   │
                      │   Gameplay   │
                      └──────────────┘
```

---

## Phase 2b: New Game - World Building

```
┌─────────────────────────────────────────────────────────────────┐
│              PHASE 2b: New Game - World & Tone Selection         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   AskUserQuestion:     │
                 │   World Concept        │
                 │   - Dark Fantasy       │
                 │   - Heroic Adventure   │
                 │   - Cosmic Horror      │
                 │   - Custom             │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   AskUserQuestion:     │
                 │   Narrative Tone       │
                 │   - Dark/Gritty        │
                 │   - Heroic/Adventure   │
                 │   - Comedy/Lighthearted│
                 │   - Mystery/Noir       │
                 │   - Horror             │
                 └────────────────────────┘
                              │
                              ▼
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ create_session() │ │   add_note()     │ │generate_world_   │
│ New session ID   │ │ Store tone tag   │ │    seed()        │
└──────────────────┘ └──────────────────┘ └──────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    WORLD SEED GENERATION                         │
│                                                                  │
│   GM executes the returned prompt to create WorldSeed JSON       │
│   Then calls save_generation_result() to store it                │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│              PARALLEL CONTENT GENERATION                         │
│                                                                  │
│   Launch 7 content-generator subagents simultaneously:           │
│                                                                  │
│   ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐               │
│   │Archetypes│ │Monsters │ │  Items  │ │Encounters│              │
│   └─────────┘ └─────────┘ └─────────┘ └─────────┘               │
│                                                                  │
│   ┌─────────┐ ┌─────────┐ ┌─────────┐                           │
│   │Locations│ │  NPCs   │ │Narrative│                           │
│   └─────────┘ └─────────┘ └─────────┘                           │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│assemble_world_   │ │validate_world_   │ │   set_time()     │
│    pack()        │ │    pack()        │ │ Initial game time│
└──────────────────┘ └──────────────────┘ └──────────────────┘
                              │
                              ▼
                      ┌──────────────┐
                      │   Phase 3:   │
                      │  Character   │
                      │   Creation   │
                      └──────────────┘
```

---

## Content Generator Subagent Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                 CONTENT-GENERATOR SUBAGENT                       │
│                 (One per content type)                           │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 1: Call Generator │
                 │ generate_<type>()      │
                 │ Returns: prompt +      │
                 │          stepId        │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 2: Execute Prompt │
                 │ Generate JSON content  │
                 │ matching the schema    │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 3: Save Result    │
                 │ save_generation_result │
                 │ ({sessionId, stepId,   │
                 │   result})             │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 4: Report Summary │
                 │ Content type, count,   │
                 │ notable features       │
                 └────────────────────────┘
```

---

## Phase 3: Character Creation

```
┌─────────────────────────────────────────────────────────────────┐
│                   PHASE 3: Character Creation                    │
│         ⚠️  REQUIRES WORLD PACK WITH ARCHETYPES                   │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 1: Load World Pack│
                 │ load_world_pack()      │
                 │ Extract: archetypes    │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 2: Present        │
                 │ AskUserQuestion with   │
                 │ archetypes FROM PACK   │
                 │                        │
                 │ ⚠️  NEVER invent        │
                 │    archetypes!         │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 3: Character Name │
                 │ Free text input        │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 4: Create Char    │
                 │ create_character()     │
                 │                        │
                 │ Use FROM WORLD PACK:   │
                 │ - archetype.id         │
                 │ - archetype.abilities  │
                 │ - archetype.startingHP │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 5: Track Chosen   │
                 │ Remember archetype for │
                 │ companion filtering    │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 6: Describe       │
                 │ Starting situation     │
                 │ (using session tone)   │
                 └────────────────────────┘
                              │
                              ▼
                      ┌──────────────┐
                      │  Phase 3b:   │
                      │ Party Setup  │
                      └──────────────┘
```

---

## Phase 3b: Party Setup (Multi-Player)

```
┌─────────────────────────────────────────────────────────────────┐
│                   PHASE 3b: Party Setup                          │
└─────────────────────────────────────────────────────────────────┘
                              │
          ┌───────────────────┼───────────────────┐
          ▼                   ▼                   │
┌──────────────────┐ ┌──────────────────┐        │
│ create_player()  │ │ create_player()  │        │
│ GM (AI)          │ │ Human Player     │        │
│ role: "gm"       │ │ role: "pc"       │        │
│ controlType: "ai"│ │ controlType:     │        │
└──────────────────┘ │   "human"        │        │
                     │ characterId:     │        │
                     │   <pc-id>        │        │
                     └──────────────────┘        │
                              │                  │
                              ▼                  │
                 ┌────────────────────────┐      │
                 │   AskUserQuestion:     │      │
                 │   Party Size           │      │
                 │   - Solo Adventure     │      │
                 │   - One Companion      │      │
                 │   - Full Party (2)     │      │
                 └────────────────────────┘      │
                              │                  │
              ┌───────────────┴───────────────┐  │
              ▼                               ▼  │
    ┌─────────────────┐             ┌─────────────────┐
    │ Solo: Skip to   │             │ Companions:     │
    │ Phase 4         │             │ Create AI Party │
    └─────────────────┘             └─────────────────┘
                                              │
                                              ▼
┌─────────────────────────────────────────────────────────────────┐
│              FOR EACH AI COMPANION                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ AskUserQuestion:       │
                 │ Companion Archetype    │
                 │                        │
                 │ ⚠️  FROM WORLD PACK     │
                 │ ⚠️  EXCLUDE already     │
                 │    chosen archetypes   │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ AskUserQuestion:       │
                 │ AI Playstyle           │
                 │ - Tactical             │
                 │ - Roleplay             │
                 │ - Cautious             │
                 │ - Reckless             │
                 └────────────────────────┘
                              │
                              ▼
          ┌───────────────────┼───────────────────┐
          ▼                                       ▼
┌──────────────────────────┐      ┌──────────────────────────┐
│ create_character()       │      │ create_player()          │
│ Companion character      │      │ AI player                │
│                          │      │ role: "pc"               │
│ Use FROM WORLD PACK:     │      │ controlType: "ai"        │
│ - archetype.id           │      │ characterId: <companion> │
│ - archetype.abilities    │      │ aiPersona: {             │
│ - archetype.startingHP   │      │   playstyle: <chosen>    │
└──────────────────────────┘      │   talkativeness: 5       │
                                  │ }                        │
                                  └──────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Describe companion     │
                 │ How they join party    │
                 └────────────────────────┘
                              │
                              ▼
                      ┌──────────────┐
                      │   Phase 4:   │
                      │   Gameplay   │
                      └──────────────┘
```

---

## Phase 4: Gameplay Loop

```
┌─────────────────────────────────────────────────────────────────┐
│                      PHASE 4: Gameplay Loop                      │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   GET CURRENT STATE    │
                 │   - get_time()         │
                 │   - get_character()    │
                 │   - get_combat_state() │
                 └────────────────────────┘
                              │
                              ▼
           ┌──────────────────────────────────────┐
           │                                      │
           ▼                                      ▼
┌─────────────────────┐              ┌─────────────────────┐
│   EXPLORATION/      │              │      COMBAT         │
│   SOCIAL MODE       │              │       MODE          │
└─────────────────────┘              └─────────────────────┘
           │                                      │
           ▼                                      ▼
┌─────────────────────────────────────────────────────────────────┐
│                        SCENE FLOW                                │
│                                                                  │
│  ┌─────────┐    ┌─────────┐    ┌─────────┐    ┌─────────┐      │
│  │DESCRIBE │───▶│  ASK    │───▶│ RESOLVE │───▶│ UPDATE  │──┐   │
│  │ Scene   │    │ Action  │    │ Action  │    │  State  │  │   │
│  └─────────┘    └─────────┘    └─────────┘    └─────────┘  │   │
│       ▲                                                     │   │
│       └─────────────────────────────────────────────────────┘   │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      STATE UPDATES                               │
│                                                                  │
│   update_character() ─── HP, conditions, gear                    │
│   add_note() ────────── Plot developments, decisions             │
│   advance_time() ────── Time passage (5 min - 8 hours)           │
│   add_deadline() ────── Time pressure events                     │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Action Resolution

```
┌─────────────────────────────────────────────────────────────────┐
│                     ACTION RESOLUTION                            │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   Player declares      │
                 │   intended action      │
                 └────────────────────────┘
                              │
              ┌───────────────┼───────────────┐
              ▼               ▼               ▼
    ┌─────────────┐   ┌─────────────┐   ┌─────────────┐
    │ AUTO-SUCCESS│   │ ROLL NEEDED │   │  AUTO-FAIL  │
    │             │   │             │   │             │
    │ - Trivial   │   │ - Uncertain │   │ - Impossible│
    │ - No stakes │   │ - Has stakes│   │ - No way    │
    │ - Routine   │   │ - Opposition│   │             │
    └─────────────┘   └─────────────┘   └─────────────┘
              │               │               │
              │               ▼               │
              │    ┌─────────────────────┐    │
              │    │    roll_test()      │    │
              │    │                     │    │
              │    │ Difficulty:         │    │
              │    │ - EASY (DC 8)       │    │
              │    │ - STANDARD (DC 12)  │    │
              │    │ - HARD (DC 16)      │    │
              │    │ - EXTREME (DC 20)   │    │
              │    │                     │    │
              │    │ Ability:            │    │
              │    │ - STR (force)       │    │
              │    │ - AGI (finesse)     │    │
              │    │ - WIT (mental)      │    │
              │    │ - CON (endurance)   │    │
              │    └─────────────────────┘    │
              │               │               │
              │       ┌───────┴───────┐       │
              │       ▼               ▼       │
              │  ┌─────────┐    ┌─────────┐   │
              │  │ SUCCESS │    │ FAILURE │   │
              │  └─────────┘    └─────────┘   │
              │       │               │       │
              └───────┴───────┬───────┴───────┘
                              ▼
                 ┌────────────────────────┐
                 │   NARRATE RESULT       │
                 │                        │
                 │   Success: Celebrate   │
                 │   Failure: FAIL FORWARD│
                 │   (new complication,   │
                 │    partial info, etc.) │
                 └────────────────────────┘
```

---

## Combat Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                        COMBAT FLOW                               │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   start_combat()       │
                 │   - PC IDs             │
                 │   - Enemy IDs          │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   roll_initiative()    │
                 │   Set turn order       │
                 └────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      COMBAT ROUND                                │
│                                                                  │
│    ┌───────────────────────────────────────────────────────┐    │
│    │                   FOR EACH TURN                        │    │
│    │                                                        │    │
│    │   ┌──────────────┐                                     │    │
│    │   │ Announce who │                                     │    │
│    │   │ is up        │                                     │    │
│    │   └──────────────┘                                     │    │
│    │          │                                             │    │
│    │          ▼                                             │    │
│    │   ┌──────────────┐    ┌──────────────┐                │    │
│    │   │   attack()   │ OR │apply_damage()│                │    │
│    │   │   (weapon)   │    │  (effects)   │                │    │
│    │   └──────────────┘    └──────────────┘                │    │
│    │          │                                             │    │
│    │          ▼                                             │    │
│    │   ┌──────────────┐                                     │    │
│    │   │add_combat_   │ (optional)                          │    │
│    │   │  condition() │                                     │    │
│    │   └──────────────┘                                     │    │
│    │          │                                             │    │
│    │          ▼                                             │    │
│    │   ┌──────────────┐                                     │    │
│    │   │ next_turn()  │                                     │    │
│    │   │ Advance turn │                                     │    │
│    │   └──────────────┘                                     │    │
│    │                                                        │    │
│    └───────────────────────────────────────────────────────┘    │
│                                                                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │ Combat Ends?    │
                    └─────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
    ┌─────────────────┐             ┌─────────────────┐
    │    Continue     │             │   end_combat()  │
    │    (loop back)  │             │   - victory     │
    └─────────────────┘             │   - defeat      │
                                    │   - fled        │
                                    └─────────────────┘
```

---

## Multi-Player Turn Coordination

```
┌─────────────────────────────────────────────────────────────────┐
│                MULTI-PLAYER TURN COORDINATION                    │
│                  (When party has AI companions)                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │   start_turns()        │
                 │   strategy:            │
                 │   - round_robin        │
                 │   - gm_directed        │
                 │   - free_form          │
                 └────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        TURN LOOP                                 │
│                                                                  │
│    ┌───────────────────────────────────────────────────────┐    │
│    │              get_current_turn()                        │    │
│    │              → Returns player info                     │    │
│    └───────────────────────────────────────────────────────┘    │
│                              │                                   │
│              ┌───────────────┴───────────────┐                  │
│              ▼                               ▼                  │
│    ┌─────────────────────┐       ┌─────────────────────┐       │
│    │   HUMAN PLAYER      │       │    AI PLAYER        │       │
│    └─────────────────────┘       └─────────────────────┘       │
│              │                               │                  │
│              ▼                               ▼                  │
│    ┌─────────────────────┐       ┌─────────────────────┐       │
│    │ Describe situation  │       │ Describe situation  │       │
│    └─────────────────────┘       └─────────────────────┘       │
│              │                               │                  │
│              ▼                               ▼                  │
│    ┌─────────────────────┐       ┌─────────────────────┐       │
│    │ AskUserQuestion     │       │ Launch ai-player    │       │
│    │ "What do you do?"   │       │ subagent            │       │
│    └─────────────────────┘       │                     │       │
│              │                   │ Task(subagent_type: │       │
│              │                   │   "rpg:ai-player")  │       │
│              │                   └─────────────────────┘       │
│              │                               │                  │
│              ▼                               ▼                  │
│    ┌─────────────────────┐       ┌─────────────────────┐       │
│    │submit_player_action │       │ Subagent decides    │       │
│    │ Record human choice │       │ based on playstyle  │       │
│    └─────────────────────┘       │ and submits action  │       │
│              │                   └─────────────────────┘       │
│              │                               │                  │
│              └───────────────┬───────────────┘                  │
│                              ▼                                   │
│              ┌───────────────────────────────┐                  │
│              │   GM Resolves & Narrates      │                  │
│              │   (roll_test, attack, etc.)   │                  │
│              └───────────────────────────────┘                  │
│                              │                                   │
│                              ▼                                   │
│              ┌───────────────────────────────┐                  │
│              │      advance_turn()           │                  │
│              │      → Next player            │                  │
│              └───────────────────────────────┘                  │
│                              │                                   │
│                      ┌───────┴───────┐                          │
│                      ▼               ▼                          │
│               ┌───────────┐   ┌───────────┐                     │
│               │ Continue  │   │ Scene End │                     │
│               │ (loop)    │   │           │                     │
│               └───────────┘   └───────────┘                     │
│                                      │                          │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │     end_turns()        │
                 │  Return to free-form   │
                 └────────────────────────┘
```

---

## AI Player Subagent Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                    AI-PLAYER SUBAGENT                            │
│                  (Spawned for each AI turn)                      │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Input: sessionId,      │
                 │        playerId,       │
                 │        situation       │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 1: Gather Context │
                 │ get_ai_player_context()│
                 │                        │
                 │ Returns:               │
                 │ - Character details    │
                 │ - AI persona/playstyle │
                 │ - Party status         │
                 │ - Combat state         │
                 │ - Recent notes         │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 2: (Optional)     │
                 │ get_character()        │
                 │ More character details │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 3: Decide Action  │
                 │                        │
                 │ Based on playstyle:    │
                 │ ┌────────┬───────────┐ │
                 │ │tactical│ optimize  │ │
                 │ │roleplay│ character │ │
                 │ │cautious│ safe      │ │
                 │ │reckless│ dramatic  │ │
                 │ └────────┴───────────┘ │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Step 4: Submit Action  │
                 │submit_ai_player_action │
                 │                        │
                 │ - action (in-character)│
                 │ - reasoning (brief)    │
                 └────────────────────────┘
                              │
                              ▼
                 ┌────────────────────────┐
                 │ Return to GM for       │
                 │ resolution & narration │
                 └────────────────────────┘
```

---

## Status Line Format

```
┌─────────────────────────────────────────────────────────────────┐
│                     STATUS LINE FORMAT                           │
└─────────────────────────────────────────────────────────────────┘

Solo Play:
┌─────────────────────────────────────────────────────────────────┐
│  **HP:** 10/10 | **Time:** 7:30 PM | **Location:** The Docks    │
└─────────────────────────────────────────────────────────────────┘

Multi-Player:
┌─────────────────────────────────────────────────────────────────┐
│  **Kira:** 8/10 HP | **Thrak:** 12/15 HP | **Time:** 2:30 PM |  │
│  **Location:** Forest Road                                       │
└─────────────────────────────────────────────────────────────────┘

With Deadline:
┌─────────────────────────────────────────────────────────────────┐
│  **HP:** 10/10 | **Time:** 11:15 PM | **Until Midnight:** 45min │
│  **Location:** Ancient Temple                                    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Tool Reference by Phase

| Phase                    | Key Tools                                                                                                                                  |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **1: Session Selection** | `list_sessions`, `AskUserQuestion`                                                                                                         |
| **2a: Resume**           | `get_session`, `get_time`, `list_characters`, `list_players`, `load_world_pack`, `search_notes`                                            |
| **2b: New Game**         | `create_session`, `add_note`, `generate_world_seed`, `save_generation_result`, `assemble_world_pack`, `set_time`                           |
| **3: Character**         | `load_world_pack`, `create_character`, `AskUserQuestion`                                                                                   |
| **3b: Party**            | `create_player`, `assign_character`, `AskUserQuestion`                                                                                     |
| **4: Gameplay**          | `get_time`, `advance_time`, `roll_test`, `roll_dice`, `update_character`, `add_note`, `add_deadline`                                       |
| **Combat**               | `start_combat`, `roll_initiative`, `attack`, `apply_damage`, `add_combat_condition`, `next_turn`, `end_combat`                             |
| **Multi-Player**         | `start_turns`, `get_current_turn`, `advance_turn`, `end_turns`, `submit_player_action`, `get_ai_player_context`, `submit_ai_player_action` |
| **Subagents**            | `Task(rpg:content-generator)`, `Task(rpg:ai-player)`                                                                                       |
