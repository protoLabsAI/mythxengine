# Multiplayer AI GM Design: Best Practices and Recommendations

**Research Date:** 2026-03-29
**Scope:** Applied design research for MythxEngine — AI GM with WebSocket real-time sync, chat interface with embedded tool components, human players + AI companion characters.

> This document builds on the prior research in `multiplayer-rpg-mechanics.md` (2026-03-28), which covered simultaneous vs. sequential actions, AI companion loyalty systems, split-party mechanics, and the Left 4 Dead pacing model. That document is the foundational theory. This document focuses on applied design decisions for our specific architecture.

---

## Table of Contents

1. [Player Engagement in Digital Tabletop RPGs](#1-player-engagement-in-digital-tabletop-rpgs)
2. [Spotlight Management for an AI GM](#2-spotlight-management-for-an-ai-gm)
3. [NPC-to-Player Dialogue Patterns](#3-npc-to-player-dialogue-patterns)
4. [AI Companion Agency Design](#4-ai-companion-agency-design)
5. [Group Action Design Patterns](#5-group-action-design-patterns)
6. [Real-Time vs. Turn-Based Pacing](#6-real-time-vs-turn-based-pacing)
7. [Architecture Recommendations](#7-architecture-recommendations)
8. [Priority Implementation Roadmap](#8-priority-implementation-roadmap)

---

## 1. Player Engagement in Digital Tabletop RPGs

### 1.1 The Non-Active Player Problem

The core engagement problem in multiplayer turn-based RPGs: in a 4-player sequential game, any given player is non-active roughly 75% of the time. This is not a new problem. Every studied reference game handles it differently.

**Demeo (Resolution Games, 2021):** VR dungeon-crawler designed for 1–4 co-op. Engagement during others' turns comes from a combination of shared tactical stakes and environmental observation. Players can watch and discuss each other's turns freely because the camera is first-person and VR presence creates ambient engagement — you are physically present at the table. The digital equivalent is a shared viewport that all players see simultaneously, combined with open voice coordination. The lesson for text-based multiplayer: what players can say to each other during others' turns matters as much as what the game lets them do.

**Gloomhaven Digital:** The simultaneous card selection system is the key engagement mechanism. Before any turn executes, all players are simultaneously planning. The turn is less "Player A acts, others wait" and more "everyone selected cards simultaneously, now we watch the sequence execute." During execution, other players are invested because their own card selections interact with what they are watching. The lesson: eliminate pure waiting by making planning simultaneous even when resolution is sequential.

**Baldur's Gate 3 (Larian Studios):** Dialogue ownership is assigned to the character who triggers the conversation. Other co-op players observe and can vote on choices, though the owner can ignore votes. BG3 originally designed a deeper multi-player dialogue system where all players could directly participate in conversations — but it was abandoned because authored dialogue trees "blew up so hard, we just couldn't manage it" (Swen Vincke, GDC 2023). The combinatorial explosion of branching paths when multiple players each make independent choices is unmanageable in authored content.

**This constraint disappears with an AI GM.** An AI GM does not have authored trees. It generates responses dynamically. Multi-player simultaneous dialogue participation is not just feasible — it is the correct default design.

**Divinity: Original Sin 2:** The original game had a rock-paper-scissors mechanic for resolving disagreements between the two co-op players. It was scaled back in DOS2. Players consistently report the disagreement mechanic as one of DOS1's most memorable features. The lesson: player disagreement within a cooperative frame creates memorable moments. Designing for conflict-within-cooperation rather than eliminating it is the right direction.

**Spirit Island:** Asymmetric powers solve the "quarterbacking" problem — when one player dominates the group's decisions because they have the best view of the board. When every player has radically different capabilities, no one can evaluate another's decision from their own perspective. Cooperation requires real communication because each player holds different information. This maps directly to AI companion design: companions with unique capabilities make their input compositionally necessary, not optional.

### 1.2 Core Engagement Principles

The patterns distilled from these games:

**1. Eliminate pure waiting through parallel planning.** The most effective engagement solution is not "make waiting shorter" but "eliminate waiting by having something meaningful to do simultaneously." Gloomhaven does this with card selection. An AI GM can do this with intention submission, reaction slots, and private GM observations.

**2. Create shared stakes in others' turns.** Players are more engaged during another player's spotlight when the outcome affects them directly. BG3 achieves this through shared party consequences. Blades in the Dark does it through the Assist and Setup mechanics — your helping dice are on the line when someone else rolls. Design every spotlight moment to have visible stakes for non-active players.

**3. Make information asymmetry work for you.** Players who know something the characters on-screen don't know are not passive — they are tense. This is the engine of dramatic irony. Spectator engagement in theater and film works because audiences hold knowledge the characters lack. Design the AI GM to create and maintain this state deliberately.

**4. Give observers agency over their attention, not their character.** The insight from forum analysis of BG3 co-op: what players want is not a vote that gets ignored — it is influence that matters. Non-active players should have a communication channel whose outputs have real effects, even if indirect.

**5. Voice communication solves half the problem for free.** Gloomhaven Digital explicitly recommends voice chat, which makes "individual successes or failures feel shared across the team." In a chat-based interface without voice, you need to design the sharing mechanism explicitly.

---

## 2. Spotlight Management for an AI GM

### 2.1 What the TTRPG Tradition Recommends

Johnn Four's GM technique for spotlight management (from Roleplaying Tips, well-regarded in the GM community):

- Rotate spotlight every approximately 2 minutes per player
- In a 4-player session, this means 2 minutes active, 6 minutes observing, cycling
- Order spotlight transitions for dramatic effect, not for initiative order or fairness
- The sequence of reveals matters as much as the content — cut to the opposite thread at peak tension

This is the baseline. An AI GM should be able to execute this automatically and exceed it.

### 2.2 AI GM Spotlight Advantages

A human GM manages spotlight by feel and memory. An AI GM can manage it systematically:

**Engagement tracking:** The AI GM knows exactly how long each player has been non-active. It knows who has been carrying the narrative burden (submitting long, engaged responses) and who has been quiet. It can use this data to route spotlight proactively toward underserved players.

**Proactive narrative hooks:** Rather than waiting for a player to create an opportunity, the AI GM can inject character-specific hooks at the start of any scene: "As you enter the tavern, you notice the sword on the wall — the one from your father's stories" targets Player A specifically without excluding the others.

**Graduated private observations:** While Player B holds the spotlight in a negotiation, the AI GM can send Player A a private observation: "From where you're standing, you can see the merchant's hands shaking. He's lying." This keeps Player A cognitively engaged without pulling focus from Player B's moment.

### 2.3 Spotlight Cadence: Group Scenes vs. Individual Moments

The right ratio is context-dependent, not fixed. A useful starting model:

| Scene Type                    | Recommended Structure                                   | Typical Duration                        |
| ----------------------------- | ------------------------------------------------------- | --------------------------------------- |
| Combat                        | Simultaneous per-round, sequential within round         | Each player acts once per round         |
| Investigation                 | Parallel simultaneous (everyone at different locations) | Until leads converge                    |
| Negotiation / dialogue        | Sequential spotlight with observer channels             | 3–5 exchanges per player before passing |
| Planning phase                | Free simultaneous — everyone speaks                     | Until decision is made                  |
| High-stakes individual moment | Single-player spotlight with observer channels active   | As long as the moment needs             |
| Travel / downtime             | Async parallel — personalized vignettes                 | Non-blocking                            |

**The key rule: no player should be purely observing for more than 3 minutes without receiving a private observation, a spectator channel action, or a direct address from the AI GM.** This is the 2-minute Johnn Four rotation, padded by one minute to account for slower chat interactions.

### 2.4 Spotlight Transition Signals

The AI GM should use natural language to signal spotlight transitions without breaking immersion. The existing `frame_scene` tool already outputs narrative. The prompt for spotlight transitions should follow patterns like:

- Broadening the scene ("The others watch from the doorway...") before narrowing to a new character
- Using NPC attention shifts as in-world justification ("The Duchess turns her gaze toward you specifically, [Character B]...")
- Environmental beats ("A moment of quiet falls. What is each of you thinking in this pause?") to distribute attention simultaneously

### 2.5 Spectator Channel Design

The most underserved design space in digital multiplayer RPGs is structured spectator participation. Three concrete patterns for the MythxEngine chat interface:

**The Chorus Channel:** Non-active players can react to spotlight events in a shared "reactions" channel that all players see but the AI GM narrates into the scene. If Player B is in a tense negotiation, Players A, C, and D can drop emoji reactions or short text reactions ("I hold my breath") that appear in a visual sidebar. When the GM next renders scene texture, these feed in: "Your companions tense visibly as the moment stretches."

**The Private Observation:** The AI GM sends a private message to each non-active player with something they notice that others might not. This requires no UI change — it is simply a message in the chat interface tagged as private/whisper. Mechanically, this information can be acted on when that player's turn comes. It creates the dramatic irony state: the observer knows something the active character does not.

**The Advice Slot:** Non-active players can send one suggestion to the active player per scene, visible as in-character communication from their character ("[Companion name] catches your eye and gives a small shake of their head"). This converts pure watching into indirect participation without removing the active player's agency.

---

## 3. NPC-to-Player Dialogue Patterns

### 3.1 The Three Dialogue Modes

NPC dialogue in a multiplayer AI RPG naturally falls into three modes, and the AI GM needs to manage all three:

**Mode A — Party Address:** The NPC speaks to the group as a whole. "Welcome to Ashenveil. The council will see you now." All players receive this identically. No spotlight differentiation.

**Mode B — Directed Address:** The NPC focuses on a specific character. "You, the one with the red cloak — you have the look of someone who has passed through the Eastern Gate before." This creates a spotlight moment. The addressed player has primary agency; others observe through spectator channels.

**Mode C — Private Exchange:** The NPC pulls one character aside (or whispers, or slips them a note). Other characters explicitly cannot hear this. Player-knowledge and character-knowledge diverge.

The AI GM should signal mode transitions explicitly so players understand their current role.

### 3.2 Directed Address Implementation

When an NPC directs dialogue at a specific player, the chat interface should:

1. Prefix the NPC's message with the target character's name: "[NPC Name] addresses [Character Name]: ..."
2. Send a simultaneous message to non-active players activating their spectator channels: "[NPC Name] speaks privately with [Character Name]. What do you do while you wait?"
3. Route the active player's response back to the conversation thread
4. After resolution, resume party-address mode with a transition: "[NPC Name] turns back to the group..."

In the current protocol, this maps to: the AI GM calls `request_player_input` targeting the specific player, while simultaneously emitting a narrative event to all players framing the wait.

### 3.3 Group Conversations

The pattern Larian could not ship with authored trees is viable for an AI GM: all players can contribute to a negotiation scene simultaneously.

Recommended implementation for chat-based multiplayer:

**Sequential with open floor:** The NPC responds to the party. Any player can respond. The first substantive response drives the conversation thread. Other players can "add on" during the NPC's processing window without requiring strict turn order. The AI GM synthesizes multiple simultaneous inputs — if Player A says "we offer 200 gold" and Player B simultaneously adds "and our silence about the warehouse," the AI GM treats these as a combined party offer.

**Time window:** Give a 30–60 second window after an NPC speaks for party members to contribute before the AI GM resolves. This prevents one fast-typing player from dominating every exchange.

**Coordination pressure:** When the party's simultaneous inputs conflict, the AI GM should surface the conflict and force resolution: "Your companions are divided — [Character A] urges acceptance while [Character B] signals caution. What does the party do?"

### 3.4 Private Reveals and Whispers

Private exchanges are where the AI GM's capability to maintain per-player knowledge states becomes most valuable.

The technical implementation is straightforward: route specific messages to specific player WebSocket connections, not the broadcast channel. The protocol already supports this directionally — `NarrativeResponse` can be sent to a single connected client.

The design challenge is what to do with the other players during a private exchange.

Three options in order of design quality:

1. **Spectator mode with observable inference:** Other players can see that their companion is having a private conversation (a UI indicator: "[Character B] is speaking privately with the Duchess"), and can observe the companion's body language/reactions in the narrative. They cannot hear the words. Players who are observant will pick up cues. "You notice [Character B]'s expression shift from surprise to concern."

2. **Active side conversation:** While the private exchange runs, the AI GM simultaneously runs a low-stakes side scene with the other players: "While that conversation unfolds, the guards at the door are watching you carefully. What do you do?" This prevents pure passive waiting.

3. **Post-scene debrief mechanic:** After the private exchange, the AI GM creates a natural moment for the character to share (or not share) what happened: "[Character B] rejoins the group. Do you tell them what the Duchess said?" This makes the private scene's outcome a decision point, not just an information event.

### 3.5 NPC Memory Per Character

The most powerful NPC dialogue capability an AI GM has is NPCs that remember per-character history and adjust their tone accordingly.

Practical implementation: the AI GM's system prompt for each session includes the session's `relationship` state (already tracked by the `update_relationship` / `get_relationship` tools). When an NPC speaks, the GM checks relationship state before generating dialogue. An NPC who dislikes Character A but trusts Character B will be warm to B and cold to A in the same room, without explicit scripting.

This creates organic directed address — the NPC naturally focuses on the party member they like more, creating spotlight without artificial rotation.

---

## 4. AI Companion Agency Design

### 4.1 The Spectrum from Puppet to Character

AI companions in multiplayer RPGs exist on a spectrum:

| End                   | Description                                           | Examples                                   |
| --------------------- | ----------------------------------------------------- | ------------------------------------------ |
| **Pure puppet**       | Does exactly what the party tells it                  | Hirelings in old CRPGs                     |
| **Smart tool**        | Acts optimally for party goals with visible tactics   | Fully tactical AI in DOS2                  |
| **Character**         | Has preferences, can disagree, remembers interactions | Ubisoft Teammates, well-played TTRPG NPCs  |
| **Agent with agenda** | Has private goals that may conflict with party        | BSG Cylon, Baldur's Gate Origin companions |

The prior research document (`multiplayer-rpg-mechanics.md`) establishes that companions should be at the "Character" or "Agent with agenda" end of this spectrum to be genuinely engaging. This section focuses on how to implement that practically.

### 4.2 Decision Architecture: Autonomous vs. Deferred

The key tension in AI companion decision-making: companions that always defer to human players are tools; companions that never defer are disruptive. The right design is **context-sensitive autonomy**.

**Rule: companions act autonomously when it is clearly in character or clearly tactical. They defer to human players when the decision is ambiguous or high-stakes for the party.**

Concrete triggers for autonomous companion action:

- Reacting to a direct threat to themselves
- Responding to NPC dialogue directed at them specifically
- Tactical decisions within their established competency (a scout companion scouting without being told to)
- Expressing opinions at natural conversation pauses (not interrupting)
- Taking actions consistent with their stated personality when human players are focused elsewhere

Concrete triggers for deferred companion action:

- Any choice with permanent consequences for the party
- Choices that conflict with an expressed party direction
- Actions requiring trust or investment from human players
- Moral decisions with no clearly "in-character" answer

**Implementation for MythxEngine:** The current `submit_ai_player_action` and `get_ai_player_context` tools handle AI player turns. What is missing is the autonomous action trigger — a mechanism for the AI GM to interject companion agency outside formal turn structure. This should be an event type distinct from turn-based actions: a companion "observation" or "reaction" that fires between other events.

### 4.3 Responding to NPC Dialogue Directed at Companions

When an NPC specifically addresses an AI companion, the AI GM should:

1. Generate the companion's response using the companion's established personality traits and current loyalty state
2. Broadcast the exchange to all players (this is content all players should witness)
3. Allow human players to intervene before the companion's response is finalized if stakes are high ("The Inquisitor looks at [Companion Name]. Before they respond, you can jump in.")

The intervention window is critical. It prevents the AI companion from making irrevocable commitments without player awareness, and it creates a natural moment of dramatic tension: "What does [Companion] say?" creates player engagement even though the companion is AI-controlled.

### 4.4 Contribution to Group Decision-Making

The prior research document establishes the trust economy pattern. In practical terms for a chat interface:

**Opinion Expression:** When a major decision is presented to the party, AI companions should express opinions before the decision is made, not after. The companion's opinion should be grounded in their established personality and visible relationship state. "Mira frowns at the proposal. 'We've fought Aldric's men before — I don't trust his word.'"

**Opinion Weight:** Companion opinions should have mechanical weight, not just narrative flavor. Options:

- A companion who vocally supports an approach gives a small bonus to the group's roll
- A companion who vocally opposes creates a small penalty or complication, representing the cost of overruling a team member
- This is a direct translation of the Blades in the Dark "setup action" mechanic into companion agency

**Tracking Overrules:** The AI GM should track when companions' expressed opinions are overruled by the party. This feeds the loyalty state directly. A companion who is repeatedly overruled without acknowledgment drifts toward guardedness. The prior research document's companion loyalty state machine is the right data model for this.

### 4.5 Distinct Personalities That Affect Choices

Ubisoft's Narrative Director Virginie Mosser describes their approach for the Teammates prototype as: "I still write the story and character personalities, but instead of fixed lines, we create these kinds of fences that let NPCs improvise within the world but stay within the boundaries of the lore and motivations we have given them."

This "fence" model is directly implementable via the AI GM system prompt. Each companion should have:

1. **Core trait descriptors** (3–5 words): "Cautious, pragmatic, loyal to family above party, distrusts magic"
2. **Known preferences** (3–5 statements): "Prefers negotiation over combat. Suspicious of nobility. Values concrete plans over improvisation."
3. **Known history with party** (updated by AI GM): "Was overruled twice on approach to the castle. Helped Kaen escape the trap. Distrusts Lyra since the market incident."
4. **Current emotional state** (1 word): "Wary" / "Engaged" / "Conflicted" / "Resolute"

The AI GM uses this profile to generate companion dialogue and decisions. The profile is not shown to human players directly — it manifests in observed behavior over time.

The existing `update_companion_state` tool and companion loyalty tracking in the session state provide the data infrastructure. What the system prompt engineering needs to do is make this profile visible to the AI GM when generating companion responses.

---

## 5. Group Action Design Patterns

### 5.1 The Four Fundamental Patterns

**Pattern A — Simultaneous Sealed Submission:** All players submit intended actions in a declaration window (30 seconds to several minutes), then all are revealed and resolved simultaneously. Best for combat, heists, chases. See prior research document for full protocol.

**Pattern B — Sequential with Observer Channels:** One player acts at a time. Non-active players have spectator channels (reactions, private observations, advice slots). Best for negotiations, puzzles, high-stakes choices. See Section 2.5 for spectator channel design.

**Pattern C — Parallel Private Threads:** All players act simultaneously but in separate scenes. The AI GM manages each thread independently. Threads converge when characters reconnect. Best for investigation, split-party scenarios, downtime. This is the most powerful AI-GM-exclusive pattern and is discussed in the prior research document.

**Pattern D — Open Simultaneous:** Everyone can speak and act at once, with no declared order. The AI GM synthesizes simultaneous inputs. Best for planning phases, casual scenes, party deliberation. This is the default "free chat" mode.

### 5.2 Collaborative Actions (Multiple Players, One Goal)

Blades in the Dark's group action mechanic is the cleanest model for this:

- One character leads the action (rolls their ability)
- Others assist by rolling the same action — the group counts the single best result
- The leader takes 1 stress for each ally who rolled 1–3
- Characters who choose not to roll don't receive the effect

This creates several powerful dynamics:

- Assisting is a meaningful choice with a real cost to the leader
- Everyone is engaged because they're rolling simultaneously
- The outcome is one result, not four separate results to narrate
- Holding back is a legitimate choice with a cost (you don't share in the effect)

**Recommendation for MythxEngine:** Implement a `group_action` protocol variant in the game loop that:

1. The AI GM nominates a lead player and a collaborating action
2. All players simultaneously submit their contribution (assist / hold back / interfere)
3. The AI GM resolves the group action using the best result, with the leader bearing stress cost for failures
4. The narrative describes the combined effort

### 5.3 Split Party Scenarios

When the party splits, the AI GM should:

1. Acknowledge the split explicitly with a scene transition: "The group divides. [Character A] and [Character B] take the east passage. [Character C] and [Character D] head for the courtyard."
2. Manage each thread in parallel. In the chat interface, use thread indicators or labeled messages: "[East Passage]" and "[Courtyard]" prefix messages to distinguish threads.
3. Give each sub-group a narrative summary of what they can infer about the other group (sounds, timing, visible results) — not the actual events, but what a character in that position would know.
4. Design reconnection moments for maximum dramatic impact. The AI GM should control the timing of when the threads reconverge, choosing the moment for best effect.

**Thread visibility:** Consider showing non-participants a "dim" view of the other thread — they can see what is happening as players (dramatic irony) but cannot act on it in character. This is the most engaging version of the split-party mechanic.

### 5.4 Preventing One Player from Dominating Input

In free-form chat, the fastest typist or most assertive player will tend to monopolize decision-making. This is the digital equivalent of the "quarterbacking" problem.

Mitigation strategies in order of intrusiveness:

**A — Soft:** The AI GM periodically directs questions to specific players who have been quiet: "You've been quiet, [Character Name]. What are your thoughts on this?" This is socially natural and requires no mechanics.

**B — Structured:** For major decisions, the AI GM explicitly solicits all players before resolving: "Before the party commits to this plan, let me hear from everyone. [Character A]? [Character B]? [Character C]?" Resolution waits until all players have had a chance to respond (or until a timeout).

**C — Mechanical:** The Group Action protocol from Section 5.2 requires all players to submit simultaneously, structurally preventing one player from preempting others.

**D — Technical (last resort):** Input rate limiting per player per scene. This is the most intrusive option and should only be used if social and mechanical options fail. For a chat-based interface, it would feel punishing.

The recommended approach is A + B for most situations, escalating to C for high-stakes decisions.

---

## 6. Real-Time vs. Turn-Based Pacing

### 6.1 The Core Tension

A chat-based interface is inherently asynchronous — players type at different speeds, think for different amounts of time, and may be in different contexts. The game loop needs to accommodate this while still maintaining dramatic pacing.

Pure real-time (everyone acts simultaneously, no waiting): creates chaos in text chat. Impossible to follow multiple simultaneous threads. Good for action games with visual clarity, not for narrative chat.

Pure turn-based sequential (one player acts, others wait): eliminates the chaos but reintroduces the waiting problem. Slow in chat format.

The right model is **contextual pacing** — the AI GM chooses pacing mode based on scene type, tension level, and player behavior.

### 6.2 Recommended Pacing Model by Scene Type

| Scene Type         | Pacing Mode                                                                 | Timeout Approach                                    |
| ------------------ | --------------------------------------------------------------------------- | --------------------------------------------------- |
| Combat round       | Simultaneous submission, then sequential resolution                         | 60–90 seconds to submit; AI fills absent players    |
| Dialogue           | Open floor, first substantive response drives; others can add within window | 30-second window for additions after first response |
| Planning           | Open simultaneous, AI synthesizes all inputs                                | No timeout; AI closes when inputs converge          |
| High-stakes choice | Single player, explicit prompt                                              | 3–5 minute window before AI prompts for decision    |
| Investigation      | Parallel private threads, players act at own pace                           | No timeout; threads reconverge on GM call           |
| Downtime           | Async; players can respond at any point before next session beat            | Hours                                               |

### 6.3 The Soft Timeout Pattern

For scenes with a time dimension (combat, timed events), use soft timeouts rather than hard cutoffs:

1. 60% of window elapsed: AI GM sends a tension-building in-world reminder. "The smoke is thickening. You need to act soon."
2. 85% of window elapsed: AI GM directly addresses any non-responding player. "What do you do, [Character Name]?"
3. 100% of window: AI GM generates a reasonable in-character default action for non-responding players: "[Character Name] takes cover behind the pillar, waiting for a clearer opportunity." This is never punishing — it is always a defensible action.

This pattern prevents any single player's absence or slow response from blocking the whole group, while still giving everyone a real opportunity to participate.

### 6.4 Preventing Chat Dominance

A single highly engaged player can send 5–10 messages while others are still reading the first. Strategies:

**Narrative pacing control:** The AI GM holds narration after receiving one response until all players have had a window to respond. This is already a natural GM behavior — responding to the first player's action immediately while ignoring others creates a cascade where early responders get more content.

**Action batching:** In the game loop protocol, `free_text` actions from a single player within a 30-second window are batched and synthesized by the AI GM as a single contribution. This prevents message flooding.

**Explicit floor management:** For important decisions, the AI GM explicitly says who has the floor: "This is [Character A]'s decision to make." Others can comment but cannot override. This creates a named spotlight that everyone understands.

### 6.5 Async Sessions

Friends & Fables (an AI RPG platform launched commercially) takes the async model furthest: players can take turns at any time, making the game fit around modern schedules. Players can enjoy "just a scene or two in under 15 minutes" while the AI maintains narrative continuity between sessions.

For MythxEngine, async support means:

- The AI GM can hold state indefinitely between player inputs
- Scene summaries are generated when a player reconnects after absence
- The `search_notes` and session note tools already provide the infrastructure for session continuity
- Downtime scenes (travel, recovery, preparation) execute async while action scenes require synchronous presence

The practical recommendation: design the game loop to be fully async-capable, but design the primary experience for synchronous play. Async is a fallback mode when synchronous play is not possible.

---

## 7. Architecture Recommendations

### 7.1 What the Current Architecture Does Well

The MythxEngine architecture already has several foundations that align with best practices:

- **WebSocket EventBus** with per-session channels provides the real-time sync layer needed for spectator channels and simultaneous revelation
- **`request_player_input` / `submit_player_action` tools** provide the per-player targeting needed for directed dialogue
- **`get_ai_player_context` / `submit_ai_player_action` tools** provide the AI companion action framework
- **Per-player knowledge state** is partially tracked (relationship state, character state) — needs extension to support explicit "what this player knows" state
- **`start_turns` / `advance_turn` / `end_turns` tools** provide the turn coordination layer
- **`analyze_scene` and `suggest_scene_cut` tools** provide the pacing signal infrastructure

### 7.2 Missing Pieces

**A — Player-targeted narrative routing:** `NarrativeResponse` in the protocol currently does not have a `targetPlayerId` field. All narrative is broadcast. Adding a `targetPlayerId` (optional, defaults to broadcast) enables private observations, directed NPC address, and whisper mechanics without new infrastructure.

```typescript
// Proposed extension to NarrativeResponse in protocol.ts
export interface NarrativeResponse {
  type: "narrative";
  payload: {
    text: string;
    tone?: "exposition" | "dialogue" | "action" | "atmosphere";
    speaker?: string;
    // NEW: if present, only this player receives the message
    targetPlayerId?: string;
    // NEW: mode indicator for UI rendering
    narrativeMode?: "public" | "private" | "whisper" | "spectator_hint";
  };
}
```

**B — Spectator channel event type:** A new server-to-client event type for non-active player engagement. This is distinct from narrative (which is story content) — it is a meta-game signal enabling observer participation.

```typescript
// Proposed new event type
export interface SpectatorResponse {
  type: "spectator_prompt";
  payload: {
    // What the spectator can do right now
    mode: "observe_only" | "can_react" | "can_advise" | "can_whisper";
    // What the active player is doing (visible to all)
    activeSceneSummary: string;
    // Private observation for this spectator only
    privateObservation?: string;
    // Player IDs currently in spotlight
    spotlightPlayerIds: string[];
  };
}
```

**C — Simultaneous submission protocol:** The game loop needs a "declaration window" mode where the server holds actions from all players until either all have submitted or the window expires. The current protocol routes each action individually to the AI GM.

```typescript
// Proposed protocol extension
export interface SimultaneousWindowMessage {
  type: "simultaneous_window";
  payload: {
    windowId: string;
    // Who must submit before resolution
    requiredPlayerIds: string[];
    // What the scene is (for planning)
    sceneSummary: string;
    // How long players have
    deadlineMs: number;
    // Whether submissions are hidden until reveal
    hiddenUntilReveal: boolean;
  };
}
```

**D — Companion autonomous action channel:** AI companions need a way to take actions outside formal turn order. Currently the AI GM only drives companions during their declared turns. Autonomous companion reactions (to NPC dialogue, to observed events, to party tension) need a separate trigger path.

```typescript
// Proposed: AI GM can emit companion reactions at any point
export interface CompanionReactionResponse {
  type: "companion_reaction";
  payload: {
    companionPlayerId: string;
    companionCharacterId: string;
    // What the companion does/says
    reactionText: string;
    // Whether human players can intervene before this fires
    interventionWindowMs?: number;
    // Visibility
    visibility: "public" | "private_to_companion_player";
  };
}
```

### 7.3 AI GM System Prompt Extensions

The AI GM's system prompt needs additions to implement these patterns reliably. The current system prompt (from the agent configuration) should be extended with:

**Spotlight tracking section:**

```
SPOTLIGHT TRACKING:
- Track when each player last held spotlight. Target: no player more than 3 minutes observing without direct address.
- When a player has been non-active for 2+ minutes, send them a private_observation.
- After 3 minutes non-active, route an NPC line or plot development specifically to them.
```

**Companion personality profiles section:**
A structured block per AI companion with their fence constraints, current emotional state, and recent loyalty events. This should be injected into every AI GM call for sessions with active AI companions.

**Dialogue mode signaling section:**

```
DIALOGUE MODES:
- When addressing the whole party: prefix with no character name.
- When directing at one player: prefix with "[Character Name]: "
- When private: use targetPlayerId routing, not broadcast.
- Signal spectator mode to non-active players within 10 seconds of entering directed dialogue.
```

### 7.4 Chat Interface Rendering Recommendations

The chat interface can make engagement patterns visible without breaking narrative immersion:

**Turn indicator strip:** A persistent strip above the chat showing small character portraits with a subtle "active" indicator. Non-active portraits have a dim but visible presence — they are watching, not absent. When a player sends a spectator reaction, their portrait briefly brightens.

**Private message visual treatment:** Messages with `narrativeMode: "private"` render with a distinctive background (subtle dark border, lock icon) so the recipient knows this is only for them. Non-recipients see "[The GM whispers something to Character B]" — they know it happened, they don't know the content.

**Simultaneous submission UI:** When a simultaneous window is active, each player sees an input field with a countdown. Submitted players' portraits get a "locked in" indicator. When all submit or the window closes, there is a brief dramatic pause before the reveal sequence.

**Companion reaction inset:** AI companion reactions that fire outside turn order render in a slightly differentiated style (smaller text, companion portrait icon) so players understand this is autonomous companion behavior, not GM narration.

---

## 8. Priority Implementation Roadmap

### Phase 1 — Foundation (Unlocks Everything Else)

These changes require minimal UI work and fix the most significant current gaps.

| Item | What                                                              | Why First                                                                                              |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| P1-A | Add `targetPlayerId` + `narrativeMode` to `NarrativeResponse`     | Enables directed NPC dialogue and private observations. Everything else depends on per-player routing. |
| P1-B | AI GM system prompt: spotlight tracking + dialogue mode signaling | Immediately improves engagement quality without any architecture changes.                              |
| P1-C | `SpectatorResponse` event type + AI GM sends spectator prompts    | Gives non-active players something to do. Requires only new event type + AI GM logic.                  |
| P1-D | Soft timeout pattern for combat                                   | Prevents single non-responding player from blocking group. Low effort, high impact.                    |

### Phase 2 — Group Action and Simultaneous Play

| Item | What                                                | Dependency                                  |
| ---- | --------------------------------------------------- | ------------------------------------------- |
| P2-A | Simultaneous submission window in game loop         | Requires protocol extension (Section 7.2-C) |
| P2-B | Group action protocol (lead + assist pattern)       | Requires P2-A                               |
| P2-C | Split-party thread management with labeled messages | Requires P1-A (private routing)             |
| P2-D | Advice slot mechanic for observers                  | Requires P1-C (spectator channels)          |

### Phase 3 — Companion Agency

| Item | What                                                   | Dependency                                          |
| ---- | ------------------------------------------------------ | --------------------------------------------------- |
| P3-A | Companion fence profiles in AI GM system prompt        | Requires structured companion data in session state |
| P3-B | `CompanionReactionResponse` event + autonomous trigger | Requires P1-A (per-player routing)                  |
| P3-C | Companion opinion expression in decision moments       | Requires P3-A                                       |
| P3-D | Opinion overrule tracking → loyalty state impact       | Requires P3-C + existing loyalty state tracking     |

### Phase 4 — Differentiation (AI-GM-Exclusive Mechanics)

These are features no digital RPG has shipped. They require Phase 1–3 as foundation.

| Item | What                                                   | Notes                                                                                            |
| ---- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| P4-A | Per-player knowledge state tracking                    | Know exactly what each character knows; deliver personalized information                         |
| P4-B | Dramatic irony spectator mode                          | Spectators can see what active characters cannot                                                 |
| P4-C | Companion sleeper agent mechanic (loyalty shift event) | BSG mechanic; requires trust economy + P3-D                                                      |
| P4-D | Dynamic mode switching based on scene tension          | Pacing engine that automatically shifts between simultaneous/sequential based on scene signals   |
| P4-E | Cascade consequence surfacing                          | AI GM explicitly connects past decisions to present events, in-scene, for all players to witness |

---

## Key Sources

This document synthesizes findings from:

- `multiplayer-rpg-mechanics.md` (2026-03-28) — foundational theory document
- Baldur's Gate 3 co-op conversation mechanics analysis (GamingBolt, PC Gamer / Swen Vincke GDC interview)
- Larian community forums — player experience reports on co-op dialogue gaps
- Gloomhaven: co-op turn-based engagement model (Medium / Super Jump, developer interview with Mike West)
- Spirit Island: asymmetric powers and cooperative design (Cooperative Board Games review, Waterloo Touchlab research)
- Blades in the Dark: group action mechanics (official rules)
- Friends & Fables: async AI RPG design philosophy (official blog)
- Ubisoft Teammates: AI companion personality "fence" model (Ubisoft News, Variety)
- Johnn Four / Roleplaying Tips: spotlight management techniques (roleplayingtips.com)
- Left 4 Dead AI Director: pacing model reference (fandom wiki, prior research synthesis)
- Doomsday Paradise: multiplayer-native narrative design (GDC / Game Developer)
- MythxEngine codebase: `protocol.ts`, `turns.ts`, `event-flow-audit.md`, `project_multiplayer_lobby_v2.md`
