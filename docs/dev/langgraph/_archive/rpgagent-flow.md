> **🚧 ARCHIVED — historical reference only.** This document
> describes the CopilotKit + LangGraph chat stack that was removed
> when chat moved off LangGraph onto Vercel AI SDK's `streamText`
> path. The graph, the deep agent, the COORDINATOR / GM_RESEARCHER /
> AI_PLAYER subagents, and the `/api/copilotkit` route described
> here no longer exist.
>
> For the current chat architecture, see
> [`docs/dev/langgraph/chat-architecture.md`](../chat-architecture.md).

---

# RPG Agent Architecture: Deep Dive

A LangGraph developer's guide to the multi-agent system powering fluid tabletop roleplay.

---

## Design Philosophy

### The Challenge

Tabletop RPGs require an AI to constantly switch between roles:

- **World Expert**: "What's in the library's restricted section?"
- **Method Actor**: "Portray the villain in this climactic confrontation"
- **Game Master**: "Roll for perception. Partial success—you notice something's wrong"
- **Companion Controller**: "What does Thrak the Barbarian do on his turn?"

A single monolithic agent would either:

1. Be too slow (loaded with all context)
2. Be too shallow (no specialized expertise)
3. Hallucinate (making up lore instead of looking it up)

### The Solution: Cognitive Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        COORDINATOR AGENT                            │
│                    (Claude Sonnet 4.5 + 4.5)                        │
│                                                                     │
│  System Prompt: Deep Agent System + Phase Prompt + Tone Guidance    │
│  Role: Orchestrates gameplay, delegates to specialists              │
│  Tools: Session/World I/O, Characters, Combat, Time, Dice,          │
│         quick_research, batch_lookup (deterministic ~5ms)           │
│                                                                     │
│  ┌──────────────┬──────────────┐                                   │
│  │   DELEGATE   │   DELEGATE   │                                   │
│  │      ↓       │      ↓       │                                   │
│  ▼              ▼              ▼                                   │
│                                                                     │
│  ┌────────────┐ ┌────────────┐                                     │
│  │deep-roleplay│ │  ai-player │  (Subagents: LLM-based)            │
│  │(Sonnet 4.5) │ │(Sonnet 4.5)│                                     │
│  │             │ │            │                                     │
│  │Method acting│ │Companion AI│                                     │
│  │Villain voice│ │In-character│                                     │
│  └────────────┘ └────────────┘                                     │
└─────────────────────────────────────────────────────────────────────┘
```

Key insight: **Match cognitive load to model capability**.

- **Deterministic lookups → Pure functions (no LLM, ~5ms)**
- Creative roleplay → Sonnet (nuanced, expressive)
- Coordination → Sonnet (complex reasoning)

---

## The Coordinator Agent

The coordinator is the "Game Master brain"—it handles the rhythm of play and delegates specialized tasks.

### System Prompt Composition

The coordinator's system prompt is assembled from multiple sources:

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. BASE SYSTEM PROMPT (deep-agent/system.md)                    │
│    - Core GM philosophy (fail forward, yes-and, player is star) │
│    - Tool documentation                                         │
│    - Resolution mechanics (5-tier outcomes, position/effect)    │
│    - Time management                                            │
│    - Combat flow                                                 │
│    - NPC portrayal guidelines                                   │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│ 2. PHASE-SPECIFIC PROMPT (based on game state)                  │
│    - session-selection: Welcome, create/resume session          │
│    - world-creation: World pack selection/generation            │
│    - character-creation: Archetype selection, character setup   │
│    - gameplay: Full GM mode with all mechanics                  │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│ 3. TONE GUIDANCE (from session notes #tone tag)                 │
│    - Dark/Gritty: Oppressive, morally gray, costly victories    │
│    - Heroic/Adventure: Exciting, larger-than-life, wonder       │
│    - Comedy/Lighthearted: Absurd, playful, accidental victories │
│    - Mystery/Noir: Shadowy, complex, revelations                │
│    - Horror: Uneasy, wrongness, pyrrhic victories               │
└─────────────────────────────────────────────────────────────────┘
                              ↓
┌─────────────────────────────────────────────────────────────────┐
│ 4. ASSIST MODE (enables AI collaboration)                       │
│    - Instructions for working with AI companion characters      │
│    - Delegation patterns for subagents                          │
└─────────────────────────────────────────────────────────────────┘
```

### Phase Detection

```typescript
function detectGamePhase(session, worldPackId): GamePhase {
  if (!session) return "session-selection";
  if (!worldPackId) return "world-creation";
  if (Object.keys(session.characters).length === 0) return "character-creation";
  return "gameplay";
}
```

The phase determines which prompt layer is active and which behaviors are expected.

### Coordinator Tools (35 tools)

The coordinator has access to all state-changing tools:

| Category          | Tools                                                                                                                              | Purpose                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| **Session**       | `load_session`                                                                                                                     | Load current session state |
| **World**         | `load_world_summary`, `get_archetype`, `get_location`, `get_npc`, `get_monster`, `get_encounter`                                   | World pack access          |
| **Dice**          | `roll_dice`, `roll_test`                                                                                                           | All dice mechanics         |
| **Characters**    | `get_character`, `create_character`, `update_character`, `list_characters`                                                         | Character CRUD             |
| **Time**          | `get_time`, `advance_time`                                                                                                         | Time tracking              |
| **Notes**         | `add_note`, `search_notes`                                                                                                         | Session history            |
| **Combat**        | `start_combat`, `roll_initiative`, `attack`, `apply_damage`, `add_combat_condition`, `next_turn`, `end_combat`, `get_combat_state` | Full combat                |
| **Turns**         | `start_turns`, `get_current_turn`, `advance_turn`, `end_turns`, `submit_player_action`, `submit_ai_player_action`                  | Multi-player               |
| **Clocks**        | `start_situation_clock`, `tick_clock`, `get_active_clocks`                                                                         | Situation tracking         |
| **Leads**         | `reveal_lead`                                                                                                                      | Clue discovery             |
| **Relationships** | `update_relationship`                                                                                                              | NPC attitudes              |

**Design Note**: The coordinator handles research directly using deterministic lookup tools (`quick_research`, `batch_lookup`). Only creative tasks like method acting (deep-roleplay) and AI companion decisions (ai-player) are delegated to subagents.

---

## Deterministic Lookup

**Implementation**: Pure functions in `@mythxengine/tools/lookup`
**Purpose**: Fast entity lookups without LLM overhead (~5ms per lookup)

### When Coordinator Delegates

```
Player: "What do I know about the Merchant?"

Coordinator thinking:
  → Need NPC details, secrets, leverage points
  → This is a lookup, not creative work
  → Use quick_research tool (deterministic, no LLM)
```

### Deterministic Research Tools

The coordinator uses `quick_research` and `batch_lookup` tools for entity lookups:

- **Deterministic**: No LLM calls, pure function lookups
- **Fast**: ~5ms per lookup
- **Accurate**: Fuzzy name matching, cross-reference resolution
- **Access-controlled**: GM vs player access levels for secrets

| Tool             | Description                                   |
| ---------------- | --------------------------------------------- |
| `quick_research` | Fast single-entity lookup with fuzzy matching |
| `batch_lookup`   | Efficient multi-entity lookup in one call     |

---

## Subagent: Deep Roleplay

**Model**: Claude Sonnet 4.5 (expressive, nuanced)
**Purpose**: Method acting for pivotal NPC moments

### When Coordinator Delegates

```
Player: "I confront the Merchant about the contract."

Coordinator thinking:
  → This is a pivotal villain moment
  → Needs dramatic weight, authentic character voice
  → Delegate to deep-roleplay for full method acting
```

### Deep Roleplay Tools (5 tools)

| Tool                 | Purpose                                |
| -------------------- | -------------------------------------- |
| `load_world_summary` | World context                          |
| `get_npc`            | Full NPC details, motivations, secrets |
| `get_location`       | Scene setting                          |
| `get_situation`      | Narrative stakes                       |
| `get_relationship`   | History with party                     |
| `search_notes`       | Previous interactions                  |

### The Method Acting Framework

The deep-roleplay agent uses a theatrical preparation process:

```
## PREP (Character Analysis)

1. Given Circumstances   → Facts from NPC data and situation
2. Objective             → What they want RIGHT NOW
3. Superobjective        → Their life's driving force
4. Stakes                → What they lose if they fail
5. Obstacles             → Internal fears, external barriers
6. Tactics               → 3-5 action verbs (to seduce, to threaten, to probe...)
7. Emotional Palette     → Primary emotion, secondary, sensory anchors
8. Subtext               → What they mean vs. what they say
9. Physicality & Voice   → Posture, tempo, gestures, vocal qualities
10. Moment Before        → What just happened to them

## TAKE (In-Character Performance)

[The actual dialogue with stage directions]
[pauses], [voice catches], [steps closer]

## NOTES FOR GM

Suggestions for running this moment at the table
```

### Why This Works

Traditional chatbots produce generic "villain dialogue." The PREP framework forces:

- **Specificity**: Concrete details, not vague descriptions
- **Authenticity**: Character-consistent reactions
- **Subtext**: The gap between words and meaning
- **Playability**: Every element is actable by a human GM

---

## Subagent: AI Player

**Model**: Claude Sonnet 4.5 (complex reasoning)
**Purpose**: Control AI companion characters during gameplay

### When Coordinator Delegates

```
GM: "Thrak, it's your turn. The ogre looms over you."

Coordinator thinking:
  → Thrak is an AI-controlled party member
  → Need in-character decision
  → Delegate to ai-player with current combat state
```

### AI Player Tools (7 tools)

| Tool                      | Purpose                      |
| ------------------------- | ---------------------------- |
| `get_ai_player_context`   | Character + situation bundle |
| `get_character`           | Detailed character info      |
| `list_characters`         | Party member status          |
| `get_combat_state`        | Current combat details       |
| `roll_dice`               | (Usually GM does this)       |
| `roll_test`               | (Usually GM does this)       |
| `submit_ai_player_action` | Submit decided action        |

### Playstyle Framework

Each AI companion has a configured playstyle:

| Playstyle    | Decision Driver                | Risk Tolerance                        |
| ------------ | ------------------------------ | ------------------------------------- |
| **tactical** | "What's the smartest move?"    | Optimize, minimize waste              |
| **roleplay** | "What would this person do?"   | Character authenticity > optimization |
| **cautious** | "How do I keep everyone safe?" | Minimize risk, prefer defense         |
| **reckless** | "How do I make this epic?"     | Bold moves, dramatic choices          |

### Talkativeness Scale (0-10)

| Level | Style          | Example                       |
| ----- | -------------- | ----------------------------- |
| 0-2   | Nearly silent  | Grunts, nods, single words    |
| 3-4   | Terse          | "We go." "Danger ahead."      |
| 5-6   | Normal         | Speak when relevant           |
| 7-8   | Chatty         | Comments, jokes, observations |
| 9-10  | Very talkative | Running commentary            |

### Output Format

```typescript
submit_ai_player_action({
  sessionId,
  playerId,
  action:
    "I leap onto the table and launch myself at the ogre with my axe raised high. 'FOR GLORY!'",
  reasoning: "Reckless playstyle + high talkativeness. Thrak lives for battle.",
});
```

---

## Tool Flow Diagrams

### Dice Roll Flow

```
Player: "I try to pick the lock"
              │
              ▼
    ┌─────────────────┐
    │   Coordinator   │
    └────────┬────────┘
             │ Assess situation
             ▼
    ┌─────────────────┐
    │   roll_test     │ position: risky, effect: standard, difficulty: 12
    └────────┬────────┘
             │ Returns: { outcome: "partial", margin: -2, suggestedMoves: [...] }
             ▼
    ┌─────────────────┐
    │ EventCollector  │ Collects DICE_ROLLED event
    └────────┬────────┘
             │
             ▼
    ┌─────────────────┐
    │ Coordinator     │ Narrates: "The lock clicks open but you hear footsteps..."
    │ update_character│ (if consequence applied)
    │ tick_clock      │ (if auto-tick configured)
    └─────────────────┘
```

### NPC Interaction Flow

```
Player: "I want to negotiate with the crime boss"
              │
              ▼
    ┌─────────────────┐
    │   Coordinator   │ Assess: Is this pivotal?
    └────────┬────────┘
             │ Yes - villain confrontation
             ▼
    ┌─────────────────┐
    │   task: deep-   │
    │   roleplay      │
    └────────┬────────┘
             │
             ▼
    ┌─────────────────┐
    │ Deep Roleplay   │
    │   get_npc       │→ Load crime boss details
    │   get_relation  │→ Check party history
    │   search_notes  │→ Find previous encounters
    └────────┬────────┘
             │ PREP → TAKE
             ▼
    ┌─────────────────┐
    │ Returns:        │
    │ - Full method   │
    │   acting scene  │
    │ - GM notes      │
    └────────┬────────┘
             │
             ▼
    ┌─────────────────┐
    │   Coordinator   │ Weaves into narrative flow
    └─────────────────┘
```

### Combat Turn Flow (with AI Companion)

```
Combat Active, Thrak's Turn
              │
              ▼
    ┌─────────────────┐
    │   Coordinator   │ Check: Who controls Thrak?
    └────────┬────────┘
             │ AI-controlled
             ▼
    ┌─────────────────┐
    │   task:         │
    │   ai-player     │
    └────────┬────────┘
             │
             ▼
    ┌─────────────────┐
    │   AI Player     │
    │get_ai_player_ctx│→ Load Thrak + combat state
    │get_combat_state │→ Enemy positions
    └────────┬────────┘
             │ Scratchpad reasoning
             │ Apply playstyle (reckless)
             │ Consider talkativeness (9)
             ▼
    ┌─────────────────┐
    │submit_ai_player │ action: "I CHARGE!", reasoning: "..."
    │     _action     │
    └────────┬────────┘
             │
             ▼
    ┌─────────────────┐
    │   Coordinator   │
    │   roll_test     │→ Resolve Thrak's attack
    │   apply_damage  │→ If hit
    │   next_turn     │→ Advance combat
    └─────────────────┘
```

---

## Complete Tool Reference

### All 79 Shared Tools by Domain

#### Dice (3)

| Tool               | Description                                     | Events        |
| ------------------ | ----------------------------------------------- | ------------- |
| `roll_dice`        | Roll any dice expression (2d6+3, d20, etc.)     | DICE_ROLLED   |
| `roll_test`        | Skill/ability test with position/effect framing | TEST_RESOLVED |
| `roll_custom_test` | Test with custom ability/skill values           | TEST_RESOLVED |

#### Stress (4)

| Tool                 | Description                                 | Events         |
| -------------------- | ------------------------------------------- | -------------- |
| `push_roll`          | Spend 2 stress for +1d6 bonus after failure | STRESS_CHANGED |
| `resist_consequence` | Spend 1-3 stress to reduce consequence      | STRESS_CHANGED |
| `flashback`          | Spend 2 stress for retroactive preparation  | STRESS_CHANGED |
| `recover_stress`     | Recover stress during rest                  | STRESS_CHANGED |
| `get_stress`         | Get character's current stress state        | -              |

#### Sessions (3)

| Tool             | Description                                   | Events |
| ---------------- | --------------------------------------------- | ------ |
| `create_session` | Create a new game session                     | -      |
| `list_sessions`  | List all available sessions                   | -      |
| `load_session`   | Load session state (characters, combat, time) | -      |

#### World Pack (12)

| Tool                 | Description                              |
| -------------------- | ---------------------------------------- |
| `list_world_packs`   | List available world packs               |
| `load_world_summary` | Load compact world summary (~15KB)       |
| `get_archetype`      | Get full archetype details               |
| `get_location`       | Get full location details                |
| `get_npc`            | Get full NPC details (including secrets) |
| `get_monster`        | Get full monster details                 |
| `get_item`           | Get full item details                    |
| `get_encounter`      | Get full encounter details               |
| `get_condition`      | Get full condition details               |
| `get_situation`      | Get full situation details               |
| `get_arc`            | Get full arc details                     |
| `get_faction`        | Get full faction details                 |

#### Characters (4)

| Tool               | Description                        | Events            |
| ------------------ | ---------------------------------- | ----------------- |
| `create_character` | Create a new character             | CHARACTER_CREATED |
| `get_character`    | Get character details              | -                 |
| `update_character` | Modify HP, conditions, gear, flags | CHARACTER_UPDATED |
| `list_characters`  | List all characters in session     | -                 |

#### Time (2)

| Tool           | Description                         | Events        |
| -------------- | ----------------------------------- | ------------- |
| `get_time`     | Get current game time and deadlines | -             |
| `advance_time` | Advance time by minutes             | TIME_ADVANCED |

#### Notes (2)

| Tool           | Description                    |
| -------------- | ------------------------------ |
| `add_note`     | Add timestamped note with tags |
| `search_notes` | Search notes by keyword/tags   |

#### Combat (8)

| Tool                   | Description                        | Events            |
| ---------------------- | ---------------------------------- | ----------------- |
| `start_combat`         | Initialize combat with combatants  | COMBAT_STARTED    |
| `roll_initiative`      | Roll initiative and set turn order | -                 |
| `attack`               | Perform an attack                  | DAMAGE_TAKEN      |
| `apply_damage`         | Apply damage directly              | DAMAGE_TAKEN      |
| `add_combat_condition` | Add condition to combatant         | CHARACTER_UPDATED |
| `next_turn`            | Advance to next turn               | TURN_ADVANCED     |
| `end_combat`           | End combat with outcome            | COMBAT_ENDED      |
| `get_combat_state`     | Get current combat state           | -                 |

#### Turns (8)

| Tool                      | Description                   |
| ------------------------- | ----------------------------- |
| `start_turns`             | Begin turn-based coordination |
| `get_current_turn`        | Get active player info        |
| `advance_turn`            | Move to next player           |
| `end_turns`               | Return to free-form play      |
| `request_player_input`    | Mark human as awaiting input  |
| `submit_player_action`    | Record human player's action  |
| `get_ai_player_context`   | Get context for AI decision   |
| `submit_ai_player_action` | Record AI player's action     |

#### Clocks (6)

| Tool                    | Description                 | Events        |
| ----------------------- | --------------------------- | ------------- |
| `start_situation_clock` | Begin tracking situation    | CLOCK_STARTED |
| `tick_clock`            | Advance clock by one stage  | CLOCK_TICKED  |
| `get_active_clocks`     | Query all running clocks    | -             |
| `pause_clock`           | Suspend a clock             | -             |
| `resume_clock`          | Resume a paused clock       | -             |
| `check_clock_triggers`  | Check for triggered effects | -             |

#### Leads (5)

| Tool                       | Description              |
| -------------------------- | ------------------------ |
| `get_available_leads`      | Query discoverable leads |
| `reveal_lead`              | Mark lead as discovered  |
| `search_leads`             | Find leads by keyword    |
| `get_discovered_leads`     | List discovered leads    |
| `suggest_lead_opportunity` | Three Clue Rule support  |

#### Relationships (5)

| Tool                      | Description                         |
| ------------------------- | ----------------------------------- |
| `get_relationship`        | Query NPC relationship state        |
| `initialize_relationship` | Set up NPC tracking                 |
| `update_relationship`     | Record interactions, shift attitude |
| `list_relationships`      | All tracked NPCs                    |
| `get_npc_disposition`     | Quick attitude check                |

#### Generation (11)

| Tool                     | Description                   |
| ------------------------ | ----------------------------- |
| `generate_world_seed`    | Create world foundation       |
| `generate_archetypes`    | Create playable classes       |
| `generate_monsters`      | Create enemies by tier        |
| `generate_items`         | Create equipment              |
| `generate_encounters`    | Create encounters             |
| `generate_locations`     | Create places                 |
| `generate_npcs`          | Create named characters       |
| `generate_narrative`     | Create plot hooks             |
| `generate_situations`    | Create Alexandrian situations |
| `generate_arcs`          | Create story arcs             |
| `resume_generation`      | Resume interrupted generation |
| `save_generation_result` | Save LLM-generated content    |
| `assemble_world_pack`    | Combine into final pack       |

---

## Tool Access Matrix

| Tool                      | Coordinator | GM Researcher | Deep Roleplay | AI Player |
| ------------------------- | :---------: | :-----------: | :-----------: | :-------: |
| **Session/World**         |
| `load_session`            |     ✅      |      ✅       |       -       |     -     |
| `load_world_summary`      |     ✅      |      ✅       |      ✅       |     -     |
| `get_archetype`           |     ✅      |      ✅       |       -       |     -     |
| `get_location`            |     ✅      |      ✅       |      ✅       |     -     |
| `get_npc`                 |     ✅      |      ✅       |      ✅       |     -     |
| `get_monster`             |     ✅      |      ✅       |       -       |     -     |
| `get_situation`           |      -      |      ✅       |      ✅       |     -     |
| `get_arc`                 |      -      |      ✅       |       -       |     -     |
| `get_item`                |      -      |      ✅       |       -       |     -     |
| `get_encounter`           |     ✅      |      ✅       |       -       |     -     |
| `get_condition`           |      -      |      ✅       |       -       |     -     |
| `get_faction`             |      -      |      ✅       |       -       |     -     |
| **Dice**                  |
| `roll_dice`               |     ✅      |       -       |       -       |    ✅     |
| `roll_test`               |     ✅      |       -       |       -       |    ✅     |
| **Characters**            |
| `get_character`           |     ✅      |      ✅       |       -       |    ✅     |
| `create_character`        |     ✅      |       -       |       -       |     -     |
| `update_character`        |     ✅      |       -       |       -       |     -     |
| `list_characters`         |     ✅      |      ✅       |       -       |    ✅     |
| **Time**                  |
| `get_time`                |     ✅      |       -       |       -       |     -     |
| `advance_time`            |     ✅      |       -       |       -       |     -     |
| **Notes**                 |
| `add_note`                |     ✅      |       -       |       -       |     -     |
| `search_notes`            |     ✅      |      ✅       |      ✅       |     -     |
| **Combat**                |
| `start_combat`            |     ✅      |       -       |       -       |     -     |
| `roll_initiative`         |     ✅      |       -       |       -       |     -     |
| `attack`                  |     ✅      |       -       |       -       |     -     |
| `apply_damage`            |     ✅      |       -       |       -       |     -     |
| `add_combat_condition`    |     ✅      |       -       |       -       |     -     |
| `next_turn`               |     ✅      |       -       |       -       |     -     |
| `end_combat`              |     ✅      |       -       |       -       |     -     |
| `get_combat_state`        |     ✅      |       -       |       -       |    ✅     |
| **Turns**                 |
| `start_turns`             |     ✅      |       -       |       -       |     -     |
| `get_current_turn`        |     ✅      |       -       |       -       |     -     |
| `advance_turn`            |     ✅      |       -       |       -       |     -     |
| `end_turns`               |     ✅      |       -       |       -       |     -     |
| `submit_player_action`    |     ✅      |       -       |       -       |     -     |
| `submit_ai_player_action` |     ✅      |       -       |       -       |    ✅     |
| `get_ai_player_context`   |      -      |       -       |       -       |    ✅     |
| **Clocks**                |
| `start_situation_clock`   |     ✅      |       -       |       -       |     -     |
| `tick_clock`              |     ✅      |       -       |       -       |     -     |
| `get_active_clocks`       |     ✅      |      ✅       |       -       |     -     |
| **Leads**                 |
| `reveal_lead`             |     ✅      |       -       |       -       |     -     |
| `search_leads`            |      -      |      ✅       |       -       |     -     |
| `get_discovered_leads`    |      -      |      ✅       |       -       |     -     |
| `get_available_leads`     |      -      |      ✅       |       -       |     -     |
| **Relationships**         |
| `get_relationship`        |      -      |      ✅       |      ✅       |     -     |
| `update_relationship`     |     ✅      |       -       |       -       |     -     |
| `list_relationships`      |      -      |      ✅       |       -       |     -     |

---

## Event Flow: Tools to Frontend

### The Cross-Process Challenge

```
┌─────────────────────────────────────────────────────────────────┐
│  LangGraph Agent Process (:8123)                                │
│                                                                 │
│  Tool calls emit events to EventCollector                       │
│  Events collected in memory during execution                    │
│                                                                 │
│  After invoke():                                                │
│    pendingEvents = agent.drainEvents()                          │
│    → Returned in LangGraph state                                │
│    → Synced to frontend via CopilotKit                          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ CopilotKit state sync
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  Frontend (React)                                               │
│                                                                 │
│  useCoAgent("rpgAgent")                                         │
│    → state.pendingEvents                                        │
│    → useAgentEventConsumer() processes events                   │
│    → GameStateContext.dispatch() updates UI                     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Event Types

| Event               | Trigger                           | UI Effect                         |
| ------------------- | --------------------------------- | --------------------------------- |
| `DICE_ROLLED`       | `roll_dice`, `roll_test`          | Animated dice display             |
| `TEST_RESOLVED`     | `roll_test`                       | Outcome card with position/effect |
| `CHARACTER_UPDATED` | `update_character`                | HP bar, condition badges          |
| `DAMAGE_TAKEN`      | `attack`, `apply_damage`          | Damage animation, HP change       |
| `STRESS_CHANGED`    | `push_roll`, `resist_consequence` | Stress bar update                 |
| `COMBAT_STARTED`    | `start_combat`                    | Combat tracker appears            |
| `COMBAT_ENDED`      | `end_combat`                      | Combat tracker closes             |
| `TURN_ADVANCED`     | `next_turn`                       | Turn indicator moves              |
| `TIME_ADVANCED`     | `advance_time`                    | Time display updates              |
| `CLOCK_TICKED`      | `tick_clock`                      | Clock segment fills               |
| `CLOCK_STARTED`     | `start_situation_clock`           | Clock appears                     |

---

## Fluid Roleplay: Putting It Together

### Example: Complete Combat Round

```
1. GM (Coordinator): "The ogre swings its club at Kira!"
   → roll_test({ character: "kira", attribute: "AGI", difficulty: 14, position: "risky" })
   → Event: TEST_RESOLVED { outcome: "partial", margin: -2 }
   → "You dodge most of the blow but take a glancing hit."
   → apply_damage({ character: "kira", amount: 4 })
   → Event: DAMAGE_TAKEN { characterId: "kira", damage: 4 }

2. GM (Coordinator): "Thrak, you're up!"
   → Detect: Thrak is AI-controlled
   → Delegate: task(ai-player, { situation: "Ogre just hit Kira, your turn" })

3. AI Player:
   → get_ai_player_context({ playerId: "thrak" })
   → Scratchpad: Reckless playstyle, Kira is hurt, ogre is open
   → submit_ai_player_action({
       action: "I roar and charge the ogre, bringing my axe down in a devastating overhead strike!",
       reasoning: "Reckless playstyle, protecting wounded ally, dramatic moment"
     })

4. GM (Coordinator):
   → Receives Thrak's action
   → roll_test({ character: "thrak", attribute: "STR", difficulty: 12, position: "desperate" })
   → Event: TEST_RESOLVED { outcome: "success", margin: 5 }
   → "Your axe bites deep! The ogre staggers back, black blood spraying."
   → attack({ attacker: "thrak", target: "ogre", damage: "1d12+4" })
   → Event: DAMAGE_TAKEN

5. GM (Coordinator): "The ogre is badly wounded and enraged. Kira, what do you do?"
   → next_turn()
   → Event: TURN_ADVANCED
```

### Example: NPC Confrontation

```
1. Player: "I corner the Merchant and demand he release my friend's soul."

2. GM (Coordinator):
   → Assess: This is the climactic villain confrontation
   → Delegate: task(deep-roleplay, { npcId: "merchant", situation: "..." })

3. Deep Roleplay:
   → get_npc({ npcId: "merchant" })
   → get_relationship({ npcId: "merchant" })
   → search_notes({ query: "merchant" })

   → PREP:
     - Objective: Test if mortal can offer something interesting
     - Tactics: to probe, to tempt, to feign disinterest
     - Subtext: "Entertain me or this will be short"

   → TAKE:
     "[The Merchant doesn't look up] 'Freedom. Such a quaint word...'"
     [Full method-acted scene]

   → NOTES FOR GM:
     "Let the silence hang. His tell is leaning forward when interested."

4. GM (Coordinator):
   → Weaves the performance into the narrative
   → Prompts player for response
   → Updates relationship based on player's approach
```

---

## Performance Considerations

### Model Selection Rationale

| Agent         | Model      | Reason                               |
| ------------- | ---------- | ------------------------------------ |
| Coordinator   | Sonnet 4.5 | Complex orchestration, tool chaining |
| Deep Roleplay | Sonnet 4.5 | Nuanced creative writing             |
| AI Player     | Sonnet 4.5 | Complex tactical/roleplay reasoning  |

### Cost Optimization

1. **Deterministic lookups**: `quick_research`/`batch_lookup` eliminate 10-20 LLM calls/session
2. **Lookup caching**: World pack summary cached per session
3. **Subagent scoping**: Each subagent has minimal tools for its task
4. **Event batching**: Collect events during execution, sync once at end

### Latency Targets

| Operation        | Target    | Strategy                                         |
| ---------------- | --------- | ------------------------------------------------ |
| Dice roll        | <500ms    | Direct tool call, no delegation                  |
| **World lookup** | **<10ms** | **Deterministic `quick_research` (100x faster)** |
| NPC dialogue     | 2-4s      | Sonnet deep-roleplay, worth the quality          |
| AI player turn   | 1-2s      | Sonnet ai-player, context-aware                  |

---

## Extension Points

### Adding a New Subagent

1. Define tool list in `llm-subagents.ts`
2. Create prompt in `packages/prompts/src/raw/deep-agent/`
3. Create factory function returning `RPGSubAgent`
4. Add to subagents array in `createRPGDeepAgent()`

### Adding New Tools to Existing Agents

1. Add tool name to appropriate `*_TOOLS` array
2. Tool must exist in `@mythxengine/tools` allSharedTools
3. Subagent prompt should document the tool's purpose

### Custom Playstyles

Extend the AI Player framework:

```typescript
// In ai-player.md prompt
playstyles: {
  "tactical": "Optimize for effectiveness",
  "roleplay": "Character authenticity over optimization",
  "cautious": "Minimize risk",
  "reckless": "Maximize drama",
  "custom:scholar": "Seek knowledge, avoid violence, ask questions"  // Custom
}
```

---

## File Reference

| File                                                   | Purpose                                 |
| ------------------------------------------------------ | --------------------------------------- |
| `packages/agents/src/rpg-deep-agent.ts`                | Coordinator agent factory               |
| `packages/agents/src/subagents/llm-subagents.ts`       | Subagent definitions + tool lists       |
| `packages/agents/src/graph/builder.ts`                 | LangGraph StateGraph construction       |
| `packages/agents/src/graph/state.ts`                   | CopilotKit state annotation             |
| `packages/agents/src/graph/deterministic-nodes.ts`     | **NEW**: Pure function lookup nodes     |
| `packages/tools/src/lookup/`                           | **NEW**: Deterministic entity lookups   |
| `packages/tools/src/lookup/entity-resolver.ts`         | Entity lookup + fuzzy matching          |
| `packages/tools/src/lookup/formatter.ts`               | Markdown formatting (GM/player access)  |
| `packages/tools/src/lookup/research-tool.ts`           | `quick_research` + `batch_lookup` tools |
| `packages/prompts/src/raw/deep-agent/system.md`        | Base coordinator prompt                 |
| `packages/prompts/src/raw/deep-agent/deep-roleplay.md` | Method acting prompt                    |
| `packages/prompts/src/raw/deep-agent/ai-player.md`     | AI companion prompt                     |
| `packages/prompts/src/raw/deep-agent/phase-*.md`       | Phase-specific prompts                  |
| `packages/prompts/src/raw/deep-agent/tone-guidance.md` | Tone adaptation                         |
| `packages/tools/src/`                                  | All shared tool implementations         |
