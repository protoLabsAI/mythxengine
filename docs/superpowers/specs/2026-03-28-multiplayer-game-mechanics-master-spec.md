# MythxEngine Multiplayer Game Mechanics — Master Spec

## Vision

An AI-powered RPG where every player is always engaged, the AI GM manages parallel storylines simultaneously, companions have genuine agency and hidden loyalty, and the game dynamically switches between action modes based on narrative tension. The thing Larian couldn't ship, the thing human GMs can't sustain, made native.

## The Three Pillars

### Pillar 1: Dynamic Action Modes

The AI GM seamlessly switches between simultaneous, sequential, and parallel modes based on scene context. Players don't need to understand the mode — they just respond to what the GM asks.

### Pillar 2: Asymmetric Information & Private State

Each player has their own knowledge state. The AI tracks what each character knows, has seen, and has been told privately. Dramatic irony is a feature, not a bug.

### Pillar 3: Living Companions

AI companions are first-class characters with goals, opinions, loyalty states, and the capacity for genuine betrayal. They remember everything and act on it.

---

## System 1: Dynamic Mode Switching

### Modes

**Simultaneous Action** — all human players submit actions at the same time. AI resolves together.

- Triggered when: all characters in same location, time pressure, stakes affect everyone
- UI: all players see action form simultaneously, countdown timer, "✓ Player submitted" indicators
- Resolution: AI narrates all actions interleaved in one dramatic sequence
- Example: "The alarm rings. Everyone — what's your first move?"

**Sequential Spotlight** — one player acts while others observe (and can react).

- Triggered when: intimate scenes, one character has unique access, high-stakes personal choice
- UI: active player gets full action form, others see "Watching [Character]..." with optional reaction input
- Spectator tools: chorus comments, strategic advice, emotional reactions
- Example: "The door closes. You're alone with the informant. What do you say?"

**Parallel Private Threads** — each player gets their own narrative simultaneously.

- Triggered when: party splits, secret meetings, personal downtime, information-gathering
- UI: each player sees their own narrative stream, others see "Meanwhile..." summary
- Convergence: AI reconnects threads when characters meet again
- Example: "The group spreads out across the market. What does each of you do?"

### Mode Selection Logic

The AI GM evaluates these signals:

```
IF all_characters_same_location AND (time_pressure OR high_stakes_group_decision):
  → SIMULTANEOUS

IF one_character_unique_access OR intimate_scene OR hard_personal_choice:
  → SEQUENTIAL SPOTLIGHT on that character

IF characters_physically_separated OR secret_info_needed OR downtime:
  → PARALLEL PRIVATE

DEFAULT:
  → SIMULTANEOUS (keeps everyone engaged)
```

### System Prompt Integration

Add to gameplay system prompt:

```
## Multiplayer Mode

This session has {N} human players and {M} AI companions.

Human players: {list with character names}
AI companions: {list with character names and playstyles}

### Action Mode Selection

You MUST choose an action mode for each decision point:

**Simultaneous** — use `request_party_actions` when all characters should act at once.
Frame as: "What does everyone do?" All players submit simultaneously.

**Sequential Spotlight** — use `request_player_action` with a specific playerId
when one character's choice is pivotal. Others observe and may react.
Frame as: "[Character], this is your call."

**Parallel Private** — use `request_private_scene` when characters split up
or need private moments. Each player gets their own narrative thread.
Frame as: "The group splits up. [Character A], you head to the docks..."

### Pacing Guidelines
- Alternate between modes to keep all players engaged
- Track who has been spotlighted — rotate attention
- Use simultaneous as default for routine decisions
- Use spotlight for dramatic moments that deserve full attention
- Use parallel when the fiction demands separation
```

---

## System 2: Per-Player Knowledge State

### Concept

Each player character has a `knowledgeState` — a structured record of what they know, have seen, and have been told. The AI GM references this when narrating to ensure characters don't act on information they shouldn't have.

### Data Model

```typescript
interface CharacterKnowledge {
  characterId: string;

  /** Facts this character has learned (indexed by topic) */
  knownFacts: Array<{
    id: string;
    topic: string;
    fact: string;
    source: "witnessed" | "told_by_npc" | "told_by_player" | "deduced" | "private_scene";
    learnedAt: string; // ISO timestamp
    confidential: boolean; // true if learned in private
  }>;

  /** NPCs this character has personally interacted with */
  npcEncounters: Array<{
    npcId: string;
    interactions: number;
    lastSeen: string;
    personalReputation: number; // -100 to 100
  }>;

  /** Locations this character has personally visited */
  visitedLocations: string[];

  /** Secrets this character knows (may conflict with others' knowledge) */
  secrets: Array<{
    id: string;
    content: string;
    sharedWith: string[]; // characterIds who also know
  }>;
}
```

### AI GM Integration

When narrating to a specific player or resolving their action:

```
Context for [Character Name]:
- Knows: {relevant known facts}
- Doesn't know: {important things other characters know but this one doesn't}
- Has met: {NPCs encountered}
- Has visited: {locations seen}

Narrate accordingly — this character should NOT reference information they haven't learned.
```

### Private Revelations

The AI GM can deliver private information to one player:

```typescript
// New tool
reveal_private_info({
  targetPlayerId: "player-123",
  info: "You notice the merchant's hands are shaking. He's hiding something.",
  category: "observation",
});
```

Other players see: "[Character] notices something but doesn't share it yet."
The player decides when/whether to share with the party.

---

## System 3: Living Companions (Loyalty & Agency)

### Companion Personality Model

Each AI companion has:

```typescript
interface CompanionState {
  characterId: string;

  /** Core personality (immutable) */
  personality: {
    values: string[]; // e.g., ["loyalty", "survival", "knowledge"]
    fears: string[]; // e.g., ["abandonment", "the unknown"]
    quirks: string[]; // e.g., ["hums when nervous", "never makes eye contact"]
  };

  /** Dynamic loyalty (changes based on interactions) */
  loyalty: {
    toParty: number; // 0-100, overall party loyalty
    toPlayers: Record<string, number>; // per-player trust
    hiddenAgenda: string | null; // secret goal, null if none
    loyaltyShiftTriggers: Array<{
      condition: string; // e.g., "party abandons civilians"
      effect: "increase" | "decrease" | "betray" | "sacrifice";
      magnitude: number;
    }>;
  };

  /** Opinion state */
  opinions: {
    currentMood: string;
    pendingGrievances: string[]; // things they haven't spoken up about yet
    admirations: string[]; // things they respect about party members
    disagreements: string[]; // active disagreements with party direction
  };

  /** Memory of significant events */
  memories: Array<{
    event: string;
    emotionalImpact: "positive" | "negative" | "complex";
    resolved: boolean;
  }>;
}
```

### BSG-Style Loyalty Shifts

At world creation, some companions get hidden loyalty triggers:

```typescript
// Set during world gen, invisible to players
loyaltyShiftTriggers: [
  {
    condition: "party discovers the Signal's true nature",
    effect: "betray",
    magnitude: 80,
    // When this triggers, the companion's hidden agenda activates
  },
  {
    condition: "party member saves companion's life",
    effect: "increase",
    magnitude: 30,
  },
];
```

The AI GM evaluates these after each narrative beat. When a trigger fires:

1. Companion's behavior subtly changes (the AI narrates differently)
2. Other characters might notice via perception/insight checks
3. The betrayal (or sacrifice) plays out over multiple scenes, not instant

### Companion Voice in Narrative

Companions should actively participate:

- Voice opinions during planning: "I don't like this plan. We should go south."
- React emotionally to events: "Iris slams her fist against the wall. 'We left them behind.'"
- Have private moments: parallel private thread where companion approaches one player alone
- Occasionally refuse: "Hector shakes his head. 'I won't do that. Find another way.'"

---

## System 4: Spectator Engagement (The Chorus)

### When It's Not Your Turn

Non-active players have four engagement tools:

**1. Chorus Channel**
A real-time comment stream visible to all OTHER non-active players (not the active player).

- Players type reactions, jokes, predictions
- Creates a "watching with friends" social experience
- AI GM can optionally weave chorus reactions into environmental flavor

**2. Private GM Whispers**
The AI GM sends private observations to non-active players:

- "From where you're standing, you can see something [active player] can't — the guard behind the pillar is signaling to someone."
- These become knowledge state entries the player can use later

**3. Strategic Advice**
Non-active players can send one-line in-character suggestions to the active player:

- Appears as: "[Companion Name] catches your eye and signals: 'Check the left corridor.'"
- Active player can acknowledge or ignore
- Limited to prevent spam (one per spotlight turn)

**4. Crowd Pulse**
For high-stakes moments, all non-active players simultaneously submit a one-word emotional reaction:

- "Dread" / "Hope" / "Rage" / "Awe"
- AI GM synthesizes into scene flavor: "A palpable tension fills the air. Even Iris, who fears nothing, tightens her grip on her weapon."

---

## System 5: Narrative Pacing Engine (AI Director)

### Pacing States

```
SETUP → RISING → PEAK → RESOLUTION → DECOMPRESSION → repeat
```

The AI GM tracks:

- **Scene tension level** (0-100)
- **Per-player engagement** (time since last spotlight, actions taken, messages sent)
- **Narrative arc position** (how close to act climax)
- **Emotional variety** (avoiding monotone — comedy after horror, quiet after chaos)

### Pacing Rules

```
IF player_not_spotlighted_for > 3_narrative_beats:
  → create opportunity for that player's character

IF tension_sustained_high > 5_minutes:
  → insert breathing room (travel, camp, humor)

IF all_players_submitted_actions_quickly:
  → they're engaged, increase pace

IF response_times_increasing:
  → they're losing interest, introduce a complication or shift to parallel

IF one_player_dominating:
  → give them a complication, spotlight someone else
```

### Implementation

Store pacing state in session:

```typescript
interface PacingState {
  currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
  tensionLevel: number;
  perPlayerSpotlight: Record<
    string,
    {
      lastSpotlightAt: string;
      totalSpotlightBeats: number;
      currentEngagement: "active" | "observing" | "disengaged";
    }
  >;
  sceneBeatCount: number;
  lastModeSwitch: string;
}
```

Inject into system prompt:

```
## Pacing State
Current phase: RISING
Tension: 72/100
Player spotlight deficit: Cass Meridian (3 beats without spotlight)
Suggestion: Give Cass a personal moment or observation soon.
```

---

## Implementation Roadmap

### Phase 1: Foundations (Week 1-2)

1. **`request_party_actions` tool** — simultaneous action collection
2. **Action round UI** — all players prompted, submission indicators, timeout
3. **Per-player knowledge state** in session schema
4. **System prompt multiplayer awareness** — mode selection, player list
5. **Companion opinion/mood tracking** in session state

### Phase 2: Dynamic Modes (Week 3-4)

1. **Mode switching logic** in system prompt
2. **`request_private_scene` tool** — parallel private threads
3. **Private revelation delivery** — `reveal_private_info` tool
4. **Sequential spotlight with spectator tools** — chorus channel, advice
5. **Companion voice integration** — opinions, reactions, refusals

### Phase 3: Deep Systems (Week 5-6)

1. **Loyalty shift engine** — trigger evaluation after each beat
2. **BSG-style hidden agendas** — set at world gen, activate mid-game
3. **Pacing engine** — tension tracking, spotlight rotation, engagement monitoring
4. **Crowd pulse mechanic** — emotional reactions woven into narrative
5. **Parallel private thread convergence** — reconnecting split parties

### Phase 4: Polish (Week 7-8)

1. **Per-player narrative adaptation** — AI adjusts tone/detail per player preference
2. **Companion memory persistence** — cross-session loyalty and opinion carryover
3. **Dramatic irony tools** — players can see what their character can't
4. **Replay/recap system** — "Previously on..." with per-player perspective
