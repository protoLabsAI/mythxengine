# Multiplayer Turn Mechanics for AI-Powered Tabletop RPGs

**Research Date:** 2026-03-28
**Scope:** Product roadmap research — innovative mechanics for an AI GM engine with 1–4 human players, first-class AI companions, synchronous/asynchronous play, and real-time streaming.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Simultaneous vs Sequential Actions](#2-simultaneous-vs-sequential-actions)
3. [Split-Party and Asymmetric Information](#3-split-party-and-asymmetric-information)
4. [AI GM Unique Capabilities](#4-ai-gm-unique-capabilities)
5. [High-Stakes Individual Moments](#5-high-stakes-individual-moments)
6. [Competitive and Betrayal Mechanics](#6-competitive-and-betrayal-mechanics)
7. [CRPG Multiplayer References](#7-crpg-multiplayer-references)
8. [The Engagement Problem](#8-the-engagement-problem)
9. [Dynamic Mode Switching](#9-dynamic-mode-switching)
10. [Implementation Sketches](#10-implementation-sketches)
11. [Synthesis and Recommendations](#11-synthesis-and-recommendations)
12. [Sources](#12-sources)

---

## 1. Executive Summary

The central design challenge for an AI-powered multiplayer RPG is that the AI GM is not bound by the physical and cognitive constraints that shaped traditional turn mechanics. A human GM can only hold one conversation at a time, cannot secretly personalize every player's experience, and cannot track hundreds of hidden state variables simultaneously. An AI GM can do all of these.

This document argues that the right frame is not "which existing turn system should we adopt?" but rather "which mechanics become newly possible when the referee is an AI, and how do we design toward those?"

Key findings:

- **Simultaneous action submission** (Diplomacy, Gloomhaven) eliminates first-mover advantage and creates natural dramatic tension during reveal. It suits scenes where all characters act in roughly the same time window.
- **Sequential spotlight** suits high-stakes individual moments where one character's choice changes everything.
- **The AI's superpower is parallel private scenes** — managing four separate narrative threads simultaneously in ways no human GM could sustain.
- **AI companions should be designed as first-class players with conflicting loyalties**, drawing from BSG's sleeper-agent mechanic and Night's Black Agents' Trust economy.
- **The Left 4 Dead AI Director** is the closest existing model for what an AI GM's pacing engine should look like — it continuously monitors group stress and adjusts intensity. This is directly transferable to narrative pacing.
- **Non-active player engagement** is the most underserved problem in multiplayer RPGs and the area with the most design room.
- **Dynamic mode switching** — letting the AI choose between simultaneous and sequential based on scene tension — is a novel capability that no human GM could reliably execute and that no existing digital RPG has implemented.

---

## 2. Simultaneous vs Sequential Actions

### 2.1 Reference Games

#### Diplomacy (1959)

Diplomacy is the canonical simultaneous action game. All players secretly write orders during a negotiation phase, then orders are revealed and resolved at the same moment. No player knows what others will do when they commit.

Key design properties:

- **Eliminates first-mover advantage** — because no one moves first, position in turn order has no strategic value.
- **Forces commitment under uncertainty** — players must anticipate rather than react, shifting strategy from tactics to prediction.
- **Makes negotiation the game** — the interesting decisions happen in the phase before resolution, not during it.
- **Secret yet binding commitment** is the mechanism that makes this work; without it, players would simply wait to see what others do.

The social dynamic Diplomacy creates — where promises are made, trust is extended, and betrayal is possible — is directly applicable to party-based RPG play.

#### RoboRally (1994)

RoboRally demonstrates simultaneous programming under time pressure. Each player simultaneously programs a five-instruction sequence for their robot using cards drawn from a hand of nine. Plans then execute simultaneously, with board elements (conveyor belts, lasers) activating between registers.

Key design properties:

- **Chaos emerges from plan collision** — your plan was perfect until someone's robot pushed yours three squares off course. The remainder of your program is now wrong.
- **Time pressure creates commitment** — a 30-second timer prevents analysis paralysis.
- **Partial information about opponents' hands** creates inference puzzles.
- **Sequential revelation within simultaneous structure** — all five registers execute in order, so the failure of register one changes context for everyone's register two.

For narrative RPG: the "plan collision" chaos mechanic translates to scenes where everyone's plans interact — a heist where the lookout's early alarm changes the safecracker's options before they execute.

#### Gloomhaven (2017)

Gloomhaven uses simultaneous card selection for a cooperative dungeon-crawler. Each player simultaneously chooses two cards from a hand; initiative is determined by the selected cards, creating a built-in tension between action quality and turn order.

Key design properties:

- **Initiative as a tradeoff** — the card that does what you want might force you to act late; the early card might be suboptimal.
- **Open coordination is permitted** — players may discuss intentions, but cannot show cards or commit to specifics before selection.
- **Enemy behavior is deterministic and public** — players can observe what enemies will do, making the planning puzzle tractable.
- **Card loss as resource** — each use depletes your hand; running out of cards means you are eliminated. This creates a long-arc resource game beneath the tactical game.

For AI RPG: the initiative-as-tradeoff mechanic is portable. Players choose their approach (cautious, bold, creative) and the approach determines when they act — not a separate initiative roll.

### 2.2 Planning Phase → Resolution Phase in Narrative RPGs

The "planning phase → resolution phase" structure has been explored in narrative game design as a way to separate the social game (debate, persuasion, commitment) from the mechanical game (dice, consequences).

**Blades in the Dark** formalizes this as the Score structure:

- Free-form planning phase: crew debates approach, roles, contingencies.
- Engagement roll: determines starting position when action begins.
- Resolution: GM and players narrate from starting position through complications.

The planning phase is where social dynamics play out — who leads, who defers, who dissents. The AI GM can track those dynamics and use them: the player who was overruled during planning gets a private note from the GM when the plan starts failing.

**Fiasco** uses a mid-game Tilt as a structured disruption of plans — mandatory chaos inserted by the mechanics at a specific narrative beat. For AI RPG: the AI GM can insert Tilt-equivalents dynamically based on pacing analysis rather than at a fixed midpoint.

### 2.3 Secret/Hidden Action Submission

Hidden action submission creates two parallel games: the object game (what actions achieve) and the meta-game (what others think you'll do, and what you think they think you'll do).

In **Diplomacy**, the meta-game is the interesting game. In most RPGs, only the object game is modeled.

Design opportunity: submitting intended actions secretly before a scene begins, then revealing them during the scene, creates narrative suspense that mirrors cinematic reveals. The AI GM can use submitted intentions to pre-generate branching outcomes and deliver them dramatically as they become relevant.

### 2.4 When the AI Should Switch Modes

| Scene Type                      | Recommended Mode             | Reason                                                                       |
| ------------------------------- | ---------------------------- | ---------------------------------------------------------------------------- |
| Combat, chase, heist            | Simultaneous submission      | Characters act in roughly the same time window; plan collision creates drama |
| Interrogation, negotiation      | Sequential spotlight         | Each character's approach changes what options remain; order matters         |
| Planning phase                  | Simultaneous open discussion | Parallel input, no hidden information, coordination is the point             |
| High-stakes individual decision | Single-player spotlight      | One character's choice changes everything; others observe                    |
| Async between sessions          | Async submission             | Players contribute when available; AI accumulates input for next scene       |
| Private scenes                  | Separate sequential threads  | AI manages each simultaneously; characters cannot share information yet      |

---

## 3. Split-Party and Asymmetric Information

### 3.1 The Split-Party Problem in Traditional RPGs

Splitting the party is one of the most challenging situations a human GM faces. The standard technique (described in detail by Johnn Four at Roleplaying Tips) is:

1. Round-table the party to capture everyone's intentions before splitting.
2. Rotate spotlight every 2 minutes per character.
3. Apply the "Chinese Wall" — players know what others are doing, characters do not.
4. Sequence reveals for maximum dramatic effect, not chronological order.

The limitation: a human GM can only narrate one thread at a time. Players waiting for their spotlight cycle watch rather than participate.

**An AI GM can run all threads in parallel.** Players in separate scenes engage simultaneously without waiting for rotation. This is a categorical capability difference.

### 3.2 Private Scenes

Private scenes — where one or two players interact with the GM while others cannot observe — are underutilized in digital multiplayer RPGs. The capability exists in Baldur's Gate 3 (Private Dialogue mechanic) but is rarely used because it fragments the group experience.

An AI GM can make private scenes compositionally valuable by:

- **Informing public scenes with private knowledge**: information learned in a private scene becomes dramatically relevant when the full party reunites.
- **Creating player-vs-player dramatic irony**: the AI ensures other players can observe private scenes as spectators (see Section 8), so the "secret" is the character's, not the player's.
- **Feeding private scene outcomes into the shared situation**: what you did alone changes what they encounter together.

### 3.3 Parallel Storylines and Asymmetric Information

**Dramatic irony** — where the audience knows something the characters do not — is a powerful narrative tool rarely used in RPGs because human GMs cannot easily maintain separate character knowledge states.

An AI GM can:

- Track per-character knowledge states exactly.
- Deliver personalized summaries and reminders per player ("You don't know this yet, but...").
- Design scenarios where character A's ignorance of what character B did creates tension when they meet.
- Manufacture moments where players choose whether to share what they know.

Academic research on multiplayer narrative design (Multiplayer Games as a Template for Multiplayer Narratives, CEUR 2017) confirms that asymmetric information and interdependence have positive effects on perceived connectedness and engagement — players care more about what's happening at another thread when they know it will intersect with theirs.

### 3.4 Information Architecture

| Information Layer     | Who Holds It                   | Design Purpose                                                 |
| --------------------- | ------------------------------ | -------------------------------------------------------------- |
| Public fact           | All players and characters     | Shared ground truth; basis for planning                        |
| Player meta-knowledge | Players but not characters     | Enables dramatic irony; cannot be acted on without RP cost     |
| Character-private     | One character and their player | Secret objectives, private conversations, whispered intel      |
| GM-held (unrevealed)  | AI GM only                     | Future reveals, hidden antagonist knowledge, secret identities |
| Deferred              | AI GM, released on trigger     | Three-Clue Rule leads, timed reveals, earned information       |

The AI GM can maintain all five layers cleanly and release information at dramatically optimal moments.

---

## 4. AI GM Unique Capabilities

### 4.1 Personalized Narrative Per Player

A human GM narrates to the table. An AI GM can narrate to each player individually, simultaneously.

Practical forms:

- **Personalized scene framing**: player A's character grew up in this city; they notice details invisible to outsiders. Player B's character is a stranger; they notice different details.
- **Character-appropriate emotional beats**: the AI tracks each character's backstory and surfaces relevant connections without prompting.
- **Private NPC relationships**: NPC attitudes toward characters differ based on past interactions, visible only to the relevant character.

This is the tabletop equivalent of the Doomsday Paradise "play space" concept — each player navigates a meaningfully different decision space even within the same scene.

### 4.2 Complex Hidden State Tracking

Human GMs manage hidden state through notes, index cards, and memory. State drift (forgetting what was established) is common and erodes narrative coherence.

An AI GM can:

- Maintain exact relationship states for every NPC with every character.
- Track every promise made, every secret revealed, every lie told.
- Surface relevant hidden state at dramatically optimal moments ("The guard recognizes your face from the wanted poster — the one your party didn't know existed").
- Implement Situation Clocks (Blades in the Dark) and auto-tick them based on player action patterns rather than requiring explicit GM attention.

### 4.3 Real-Time Adaptation to Player Patterns

Left 4 Dead's AI Director is the most instructive existing model. It tracks:

- Individual player stress levels (health, ammo, positioning).
- Group cohesion (are players together or scattered?).
- Pacing state (build-up / sustained peak / fade / relax).
- Historical performance (is this group breezing or struggling?).

It uses these metrics to adjust enemy spawns, resource placement, and event timing — in real time, for all four players simultaneously.

Translated to narrative AI GM:

- **Player engagement signals**: Are they asking questions (curious/engaged) or giving brief responses (disengaged/frustrated)?
- **Tension tracking**: How long since a high-stakes moment? How long since a moment of levity?
- **Individual investment**: Which player has spoken least recently? Who keeps steering toward their character's personal arc?
- **Pacing state**: Is this scene running long? Is the resolution satisfying or anti-climactic?

The AI GM adjusts narrative intensity, introduces complications, and opens character-specific opportunities based on this real-time data.

### 4.4 Managing Multiple Simultaneous Conversations

During split-party scenes, the AI GM maintains separate narrative contexts for each group. This is computationally parallelizable in ways that are humanly impossible.

Design implication: **the AI GM should proactively split the party** when it serves the narrative — not wait for players to decide to split. Organic reasons (a door slams, enemies divide the group, one character is alone with the villain while others fight outside) create split-party situations that a human GM might avoid because of management complexity. An AI GM should embrace them.

### 4.5 Things an AI GM Can Do That Human GMs Cannot Feasibly Do

| Capability                                                                  | Human GM Feasibility         | AI GM Feasibility |
| --------------------------------------------------------------------------- | ---------------------------- | ----------------- |
| Track per-character knowledge states exactly                                | Very low                     | Native            |
| Deliver simultaneous private scenes                                         | Impossible                   | Native            |
| Personalize every NPC relationship per character                            | Very low                     | Native            |
| Adapt pacing in real-time based on engagement signals                       | Low                          | Native            |
| Remember every detail from all previous sessions                            | Low (relies on notes)        | Native            |
| Pre-generate branching outcomes from submitted intentions                   | Very low                     | Native            |
| Track 50+ active situation clocks                                           | Impossible                   | Native            |
| Surface dramatically optimal timing for reveals                             | Moderate (requires GM skill) | Systematic        |
| Run a sleeper-agent mechanic for an AI companion without tipping the player | Very low                     | Native            |

---

## 5. High-Stakes Individual Moments

### 5.1 Spotlight Mechanics

The spotlight mechanic — one player's character in the foreground while others observe — is well-understood in traditional RPGs. The design challenge is making observation feel like participation.

Well-designed spotlight moments share these properties:

1. **Stakes are public and shared**: everyone knows what's at risk.
2. **The active player has meaningful agency**: the outcome is not predetermined.
3. **Observers have emotional investment**: the active player's character matters to the other characters.
4. **Time pressure is appropriate**: not so fast that the player cannot engage, not so slow that observers disengage.

The Trust mechanic from Night's Black Agents offers a mechanical scaffold: players explicitly invest trust points in each other, which the trusted character can spend (for aid) or burn (for betrayal). When someone's trust points are on the line during a spotlight moment, observers have skin in the game.

### 5.2 "The Fate Is in Your Hands" Mechanic

Some narrative designs explicitly hand all agency to one player for a defined period:

- **Fiasco's scene resolution**: the player resolving a scene retains agency over outcome but surrenders control of setup to another player.
- **Blades in the Dark's lead roll in group actions**: one character leads; their outcome determines what others contribute (helping dice modify the lead roll's position, not replace it).
- **The Devil's Bargain**: one player takes a cost for the entire crew's benefit — explicitly designed to make individual sacrifice feel collective.

For AI RPG implementation: the AI GM can issue formal "hot seat" moments where one player has elevated agency for a scene, clearly communicated to all players. The AI manages the mechanical consequences while other players observe and react in real time.

### 5.3 Sacrifice and Consequence Systems

Sacrifice mechanics work when:

1. The cost is real (the character or player genuinely loses something).
2. The sacrifice is chosen, not forced (agency must be present for the emotional weight to land).
3. Others acknowledge it (the GM and other characters must respond).
4. It has lasting effects (temporary sacrifice that fully reverses is not meaningful).

Stress mechanics in Forged in the Dark systems model this well. Spending stress is a voluntary sacrifice of long-term resource for short-term gain. Trauma is the lasting consequence of running out of that resource. Characters who accumulate trauma are permanently changed.

The AI GM can track sacrifice history and surface it later: "The last time the group faced a choice this hard, [Character] took the burden alone. Who carries it this time?"

### 5.4 Cascade Consequences

High-stakes individual moments gain additional weight when their outcomes cascade visibly into later scenes. The AI GM is well-positioned to track and surface these cascades explicitly:

- NPC attitudes shift based on which character made which choice.
- Faction relationships change based on individual player decisions.
- World state changes (clocks tick, situations advance) based on what one character did.

The key is making the connection explicit and timely — not buried in session twelve's backstory, but surfaced when it's dramatically relevant.

---

## 6. Competitive and Betrayal Mechanics

### 6.1 Hidden Role Design

Social deduction games (Werewolf, Among Us, The Resistance) demonstrate that hidden-role competition within a cooperative frame is one of the most engaging multiplayer dynamics available. The design principles distilled from these games:

**Information asymmetry must be asymmetric in both directions.** The minority who know the secret can observe the majority's suspicions. The majority who are uninformed can develop tools (special roles, deduction mechanics) to level the playing field.

**Pot-stirring mechanics prevent passive betrayal.** If the traitor can win by doing nothing, the game loses energy. Mechanics that force action — mandatory contributions to group tasks, required declarations, visible behavior that can be observed — keep the game dynamic.

**Win conditions must be simple.** From Minifiniti's design guide: "Victory conditions must be explicable in one or two sentences." Grouping asymmetrical goals into broad categories helps all players assess threats without memorizing every role.

**The ratio must maintain tension.** The uninformed majority should always exceed 50% of players; otherwise, the informed minority's coordination advantage becomes overwhelming.

### 6.2 Battlestar Galactica's Sleeper Agent Innovation

BSG's board game introduced a mechanic with direct relevance to AI companion design: **a player can be on the human side during the first half and switch to the Cylon side at a midpoint reveal.** The player genuinely did not know their final loyalty when the game began.

Design properties:

- Creates genuine uncertainty in early game, even for potential traitors.
- Makes late-game suspicion spike naturally as the midpoint approaches.
- Simulates identity-level character transformation (the sleeper "awakens").
- Cannot be dismissed as pure deception game — early cooperation was real.

**For AI companions:** an AI companion could operate in genuine cooperation mode for the first arc of a campaign and receive a loyalty shift event mid-campaign, based on story triggers (an NPC they care about is threatened by the party's actions, they discover a secret about the group's benefactor, etc.). This is only feasible with an AI GM tracking the conditions.

### 6.3 Skills Check Contribution and Sabotage

BSG's Skills Checks — where all players contribute cards secretly to a pool — create a mechanic for both cooperation and covert betrayal without requiring a declared action.

For narrative RPG: scenes where all players contribute a resource (narrative detail, a favor, a risk) to a shared pool, with the AI GM able to track whether contributions are genuine or subtly sabotaged, enable betrayal mechanics without requiring explicit accusation-and-vote systems.

### 6.4 Trust Economy Design

Night's Black Agents' trust system:

- Players begin with 5 trust points to distribute.
- Awarding trust makes cooperation more effective.
- Trust can be burned by the holder (not the giver) for betrayal advantage.

This creates a trust economy where investment has real value and real risk. Players who never invest trust are safe but miss cooperation benefits. Players who over-invest are vulnerable.

For AI companion loyalty: AI companions should have a visible trust stat per companion, modified by player actions. Low trust means the companion may not share private information; very low trust means they may pursue their own agenda at a critical moment.

| Trust Level | AI Companion Behavior                                                           |
| ----------- | ------------------------------------------------------------------------------- |
| 90–100      | Transparent, proactively shares private knowledge, will sacrifice for the party |
| 70–89       | Cooperative, mostly transparent, may withhold if personal cost is high          |
| 50–69       | Functional cooperation, selective sharing, may stall on party-conflicting goals |
| 30–49       | Guarded, pursues private objectives, unreliable in crises                       |
| 10–29       | Covertly opposed, actively seeks to undermine party goals                       |
| 0–9         | Open betrayal; AI GM triggers sleeper-agent reveal scene                        |

### 6.5 AI Companions with Conflicting Loyalties

First-class AI companions require genuine agency — opinions, preferences, and goals that may conflict with the party's direction. Design principles:

1. **AI companions should have private objectives** visible only to the AI GM, shared with the companion player (if any).
2. **Opinions should be expressed mechanically, not just narratively**: the AI companion's disagreement should have a mechanical consequence (a die penalty on a plan they oppose, a bonus on one they endorse).
3. **Loyalty can be earned but not assumed**: treating a companion as a tool erodes their trust state; treating them as a peer builds it.
4. **Companions remember**: unlike scripted NPCs that reset, AI companions carry forward every significant interaction.
5. **Companions can be wrong**: their goals and opinions should be based on incomplete information, creating dramatic situations when their model of the world conflicts with reality.

Ubisoft's "Teammates" project (2025) demonstrates the commercial direction: AI companions that "respond dynamically to real-time voice commands and adapt their behavior to each situation, revealing distinct personalities along the way." The design team specifically built an API to manage hallucinations, bias, and toxicity — indicating that persona consistency and safety filtering are the primary engineering challenges, not the core design concept.

---

## 7. CRPG Multiplayer References

### 7.1 Divinity: Original Sin 2 — The Limits of Voting

DOS2 attempted a multiplayer dialogue system where all party members could contribute to conversations. The original vision included a vote-or-override mechanic similar to DOS1's rock-paper-scissors tie-breaker. The shipped version degraded to: whoever initiates the conversation is the host, others observe and can send non-binding recommendations.

What players reported missing:

- The original DOS1 mechanic where two players could roleplay their characters disagreeing.
- The rock-paper-scissors tie-breaker when players fundamentally disagreed.
- The social experience of negotiating an in-character dispute.

**Design lesson**: voting systems fail when they can be trivially ignored. The interesting design space is giving non-active players meaningful influence tools, not a vote that the active player ignores.

**Portable mechanic**: allow observers to offer the active player a face-saving alternative — a "soft veto" that changes what options are available rather than overriding a choice already made.

### 7.2 Baldur's Gate 3 — Dialogue Ownership and the Complexity Problem

BG3's dialogue system assigns ownership to the character who triggers a conversation. Other players observe and can vote on choices, but the owner decides.

The revelatory detail comes from Larian CEO Swen Vincke: BG3 originally had a deeper co-op conversation system where multiple players could participate directly in dialogues. It was abandoned because "dialogue trees blew up so hard, we just couldn't manage it" — the combinatorial explosion of branching outcomes when multiple players could each make choices was unmanageable in authored content.

**This constraint disappears with an AI GM.** An AI GM does not have authored dialogue trees. It generates narrative responses dynamically, making multi-player simultaneous dialogue participation not just feasible but straightforward.

The design opportunity BG3 could not ship becomes a native capability: all players can speak in a negotiation scene simultaneously, with the AI GM tracking and responding to each input in context.

### 7.3 Divinity: Original Sin 1 — Cooperative Disagreement

DOS1's two-player co-op system allowed both players to attempt dialogue checks, and when they disagreed on a choice, they played a mini-game to resolve the conflict. This is the only widely-shipped example of a system that treats player disagreement as a game mechanic rather than a problem to eliminate.

**Design lessons:**

- Disagreement is content, not failure.
- Resolution mechanics for disagreement (even trivial ones like rock-paper-scissors) create memorable moments.
- Players report the disagreement resolution mini-game as one of DOS1's most memorable features, despite its mechanical simplicity.

### 7.4 Doomsday Paradise — Multiplayer-Native Narrative Design

Doomsday Paradise (2023) is the most explicit attempt to design a narrative game that is "more fun multiplayer than single-player" (Shadi Taha, sole developer). Key innovations:

- **Each player has unique assigned storylines** — individual narrative threads that converge.
- **Choices simultaneously advance narrative and build the player's mechanical deck** — decision and progression are not separated.
- **More players = more chaos** — the system is explicitly designed to generate emergent complexity from multiple simultaneous agents.
- **Replayability through different decision trees** — the same event is encountered under different mechanical conditions each playthrough.

The "play space" model — where the interesting decision is not "which ending do I want?" but "how do I build toward my goal while navigating constraints?" — is directly applicable to AI RPG character design.

### 7.5 Asymmetric Co-op Games — Role Differentiation

Spirit Island's design demonstrates that asymmetric powers solve the engagement problem for non-active players. When every player has radically different capabilities:

- No player can evaluate another's decision from their own perspective.
- Cooperation requires genuine communication about different information sets.
- Every player feels essential because no one else can do what they do.

Research from the University of Waterloo Touchlab confirms: asymmetry combined with interdependence creates higher perceived connectedness and engagement than symmetric cooperative designs.

For AI companion design: companions should have capabilities no human character possesses — unique sensory access, NPC relationship knowledge, or narrative information from their private history. This makes their participation compositionally valuable rather than redundant.

---

## 8. The Engagement Problem

### 8.1 The Non-Active Player Problem

In a 4-player sequential RPG, any given player is non-active roughly 75% of the time. Traditional solutions:

- **Make waiting fast**: short turns reduce idle time but reduce depth.
- **Keep stakes visible**: players care about others' turns when consequences affect them.
- **Enable reaction**: some systems allow out-of-turn responses (Burning Wheel's Let It Ride, Blades' Resistance rolls).

None of these solve the fundamental problem: waiting is fundamentally passive.

### 8.2 Spectator Mechanics and Commentary

The most underutilized design space: **structured spectator participation**.

In film and theater, dramatic irony makes audiences active interpreters rather than passive observers — they know something the characters don't, and they watch for when it matters. RPG mechanics rarely formalize this.

Proposed mechanics for AI RPG:

**The Chorus Role**: Non-active players can, in spectator mode, submit reactions and commentary visible to all other players but not to the active character. This models Greek chorus — observers who comment on and interpret the action without intervening in it. Emotionally, it keeps non-active players engaged as narrators rather than audience.

**Private GM Side Channel**: The AI GM can send non-active players private observations while another player's spotlight is running: "You notice something the others can't see from where they're standing." This gives non-active players information that becomes relevant when they next act.

**Strategic Advice Interface**: Non-active players can send tactical suggestions to the active player, visible as character-appropriate advice from their character ("As [companion name] watches from across the room, they signal you a warning"). This converts waiting into indirect participation.

**Crowd Reaction**: For high-stakes moments, all non-active players simultaneously submit a brief emotional reaction. The AI GM aggregates these and delivers them as environmental response — the crowd's mood, the companions' visible tension — folding player engagement into the scene texture.

### 8.3 Parallel Processing as the Default

The most powerful solution to the engagement problem is architectural: **eliminate the concept of "waiting" by running all players simultaneously**.

- During investigation scenes: all players pursue leads simultaneously in different locations.
- During planning scenes: all players submit contributions to the plan simultaneously.
- During social scenes: the AI GM manages simultaneous conversations at the same gathering, reconnecting threads when characters encounter each other.
- During travel: the AI GM delivers personalized travel vignettes to each character simultaneously.

The AI GM is not managing four sequential experiences — it is managing four simultaneous ones.

### 8.4 The "Play Space" Model for Engagement

From Doomsday Paradise's design philosophy: replayability comes from meaningfully different decision trees, not more content. Applied to turn engagement:

Non-active players remain engaged when they know their future decisions depend on what they observe now. "I need to pay attention to this because my choice next will depend on what I see."

The AI GM can make this explicit: "You're watching [character]'s interrogation. How it goes will change what leverage you have when you meet the same NPC later."

---

## 9. Dynamic Mode Switching

### 9.1 The Core Capability

Dynamic mode switching — the AI GM choosing in real time whether the current scene should run as simultaneous action submission, sequential spotlight, or parallel private threads — is the mechanic most unique to an AI GM.

A human GM can switch modes but must announce it and manage the logistics manually. An AI GM can switch modes transparently, based on narrative state, without disrupting flow.

### 9.2 Decision Signals for Mode Selection

The AI GM should monitor the following signals to determine mode:

**Switch to Simultaneous when:**

- All characters are in the same location and the same time window applies to all.
- Stakes are high and plan collision is dramatically desirable.
- The scene benefits from the "planning meeting reveals character" dynamic.
- Time pressure within the fiction (the alarm is about to sound; the enemy is about to arrive).

**Switch to Sequential spotlight when:**

- One character has unique access or unique relevance to the current decision.
- The scene is intimate (one NPC speaking to the party, a negotiation with clear ownership).
- A player needs extended time to make a genuinely hard decision.
- Other players are in a position to observe and react meaningfully.

**Split to parallel private threads when:**

- Characters separate physically or informationally.
- A character has a private history with an NPC that others should not overhear.
- The GM wants to deliver personalized content without waiting for rotation.
- A secret scene would create dramatically useful asymmetric information.

**Collapse to async when:**

- Real-time tension is absent (between sessions, during downtime).
- Players have different schedules and the scene doesn't require simultaneous presence.
- Preparation and planning scenes that benefit from considered input rather than reactive play.

### 9.3 Mode Transition Design

Transitions between modes should be invisible to players where possible, and announced when they are significant. Players do not need to understand the mode; they need to understand what the AI GM is asking them to do.

Examples of implicit transition signals the AI GM might use:

- "The group spreads out across the market. What does each of you do?" → parallel simultaneous threads.
- "The door closes behind you. You're alone with the Duchess." → private sequential spotlight.
- "The alarm rings. Everyone move — what's your first action?" → simultaneous submission.
- "It's been a week of travel. Over the next few days, what's on your mind?" → async parallel.

### 9.4 The Left 4 Dead Model for Narrative Pacing

Left 4 Dead's AI Director uses four states — build-up, sustained peak, peak fade, relax — cycling players through tension and release. Its specific innovations:

- **Monitoring individual stress, not just group difficulty** — some players might be thriving while others are struggling; the Director responds to both.
- **Proactive vs. reactive pacing** — the Director doesn't wait for a metric to hit a threshold; it shapes the experience toward desired emotional states.
- **Resource scarcity as pacing tool** — health kits and ammo are placed based on pacing state, not fixed locations.

For narrative AI GM, the equivalent structure:

- **Narrative intensity states**: setup / rising action / peak tension / resolution / decompression.
- **Individual engagement tracking**: who has been spotlighted recently, whose arc is being neglected, who has been carrying the narrative burden.
- **Information scarcity as pacing tool**: when to withhold a lead vs. when to deliver one (Three Clue Rule activation based on pacing state, not player request).

### 9.5 Mid-Scene Mode Shifts Based on Tension

The most sophisticated form of dynamic mode switching: shifting modes within a scene as tension changes.

Example: A negotiation scene begins as sequential spotlight (one character speaking for the group). As it breaks down, the AI GM shifts to simultaneous submission (all characters must decide immediately what they do when the NPCs draw weapons). One character's success creates a private moment (one player's character is taken aside), while others handle the public crisis in parallel.

This is cinematically natural — camera cuts happen within scenes, not just between them. An AI GM can implement the equivalent without the management overhead that would make a human GM avoid it.

---

## 10. Implementation Sketches

### 10.1 Simultaneous Action Submission Protocol

```
Phase 1 — Declaration Window (configurable 30s–5min based on stakes)
  AI GM: posts scene setup to all players
  Each player: submits intended action privately
  AI companions: AI GM generates companion intentions based on their loyalty state

Phase 2 — Reveal
  AI GM: reveals all submitted actions simultaneously
  Players observe: whose plan conflicts with whose

Phase 3 — Resolution
  AI GM: resolves interactions (collision handling, contested actions)
  Outcomes broadcast to all players
  Private consequences delivered to relevant players only
```

**Key parameters:**

- `submissionWindowMs`: declaration window duration
- `revealSimultaneous`: whether all reveal at once or in priority order
- `allowRevision`: whether a player can update their submission before reveal (at cost)
- `companionIntentionVisible`: whether companion intentions are shown before reveal

### 10.2 AI Companion Loyalty State Machine

```
CompanionLoyaltyState {
  baseAlignment: "party" | "self" | "faction" | "hidden"
  trustScore: 0–100
  privateObjectives: Objective[]
  knowledgeSet: Fact[]           // what the companion knows that others don't
  opinionLog: Opinion[]          // expressed and unexpressed opinions
  sleepTrigger?: Condition       // BSG sleeper mechanic: loyalty shift event
}

Triggers that modify trust:
  + party respected companion's stated opinion
  + party shared risk equally with companion
  + party successfully supported companion's private objective
  - party overrode companion opinion without acknowledgment
  - party used companion instrumentally
  - party concealed information from companion
  - party's actions harmed companion's private faction

At trustScore < 10: AI GM schedules betrayal reveal scene
At sleepTrigger.met: AI GM shifts baseAlignment, optionally notifies player
```

### 10.3 Dynamic Mode Switching Decision Tree

```
OnSceneTransition():
  if all_players_in_same_location AND time_pressure:
    setMode(SIMULTANEOUS)
  elif one_player_private_scene:
    setMode(PRIVATE_SEQUENTIAL)
    offer_spectator_channel(other_players)
  elif group_deliberation:
    setMode(SIMULTANEOUS_OPEN)  // all speak, no hidden submission
  elif async_window:
    setMode(ASYNC_SUBMISSION)
  else:
    setMode(SEQUENTIAL_SPOTLIGHT)

OnTensionChange(tension_level):
  if tension_level > PEAK_THRESHOLD AND mode == SEQUENTIAL_SPOTLIGHT:
    switchMode(SIMULTANEOUS)  // "everyone act now"
  if tension_level < CALM_THRESHOLD AND mode == SIMULTANEOUS:
    switchMode(SEQUENTIAL_SPOTLIGHT)  // "settle into conversation"
```

### 10.4 Spectator Engagement Channels

```
SpectatorChannel {
  type: "chorus" | "private_observation" | "advice" | "crowd_reaction"
  visibility: "all_spectators" | "active_player_only" | "gm_only"
}

// During spotlight on Player A:
// Other players receive SpectatorChannel events:
//   - Private observations from GM: "You notice X, relevant to your arc"
//   - Advice slot: send one suggestion visible to Player A as in-character signal
//   - Chorus mode: reactions logged, GM synthesizes into scene texture
//   - At scene resolution: "crowd reaction" pulse requests all observer reactions
```

### 10.5 Trust Economy

```
TrustEconomy {
  perPlayerTrust: Map<PlayerId, TrustPoints>  // trust others have given you

  spendTrust(fromPlayer, amount, purpose):
    // fromPlayer spends trust they hold in another
    // purpose: "assist" (aid another's roll) | "burn" (betray for advantage)

  investTrust(fromPlayer, toPlayer, amount):
    // transfer trust points to another player's trust pool

  trustBalance(player): TrustPoints
    // how much trust this player holds from others
}

// AI companion trust is modified by AI GM based on interaction history
// Display: companions have a visible trust gauge; trust score not shown as number
// Threshold events: GM triggers consequence scenes at trust thresholds
```

---

## 11. Synthesis and Recommendations

### 11.1 Priority Mechanics by Development Phase

**Phase 1 — Foundation (enables everything else)**

| Mechanic                            | Why First                                               |
| ----------------------------------- | ------------------------------------------------------- |
| Per-player knowledge state tracking | Everything about asymmetric information depends on this |
| AI companion loyalty/opinion system | First-class companions require this as scaffolding      |
| Simultaneous action submission      | High impact, relatively self-contained to implement     |
| Basic spectator channels            | Immediately improves non-active player experience       |

**Phase 2 — Depth**

| Mechanic                             | Dependency                                                |
| ------------------------------------ | --------------------------------------------------------- |
| Dynamic mode switching               | Requires scene tension signals; build after pacing engine |
| Private parallel scenes              | Requires per-player knowledge states (Phase 1)            |
| Trust economy                        | Requires companion loyalty system (Phase 1)               |
| Sleeper agent / loyalty shift events | Requires trust economy (Phase 2)                          |

**Phase 3 — Differentiation**

| Mechanic                                         | Notes                                                    |
| ------------------------------------------------ | -------------------------------------------------------- |
| Cascade consequence tracking                     | Long-arc; needs multi-session infrastructure             |
| Fully dynamic pacing engine (Left 4 Dead model)  | Requires engagement signal collection over many sessions |
| Cooperative disagreement resolution (DOS1 model) | Needs UI work; technically simple, high narrative value  |

### 11.2 Design Principles Derived from Research

1. **Asymmetric information is a feature, not a bug.** Design for it explicitly. Every player should have private knowledge that others want.

2. **Waiting is the enemy; parallelism is the solution.** Default to running players simultaneously wherever the fiction permits.

3. **AI companions earn their first-class status through opinions, not dialogue.** An AI companion that agrees with everything is a sophisticated prop. One that disagrees — and is sometimes right — is a character.

4. **Trust must be a resource, not a feeling.** Make it mechanical. Players spend and earn trust; it has real consequences.

5. **Mode transitions should be invisible.** Players should never feel like they are choosing a mechanic; they should feel like the scene is changing.

6. **The Left 4 Dead pacing model applies directly to narrative.** Monitor individual and group engagement, cycle through tension states intentionally, use information scarcity as a pacing tool.

7. **The BG3 authoring constraint does not apply to AI GMs.** Design the dialogue and negotiation systems Larian could not ship. Multi-player simultaneous dialogue is now feasible.

8. **Sacrifice needs acknowledgment.** When a player makes a sacrifice, the AI GM should surface it explicitly — in the scene, in later references, in how NPCs respond. Unacknowledged sacrifice is just loss.

9. **Betrayal mechanics only work with pot-stirring.** Traitors who can win by staying quiet destroy the game's energy. Every mechanic that enables betrayal should include a mechanic that forces action.

10. **Dramatic irony is the engine of spectator engagement.** Watchers who know something actors don't are not passive — they are tense with the knowledge. Design for this state.

### 11.3 Competitive Differentiation

The combination of capabilities available to this engine — AI companions with genuine agency, simultaneous private parallel scenes, dynamic mode switching, per-player personalized narrative, and Left 4 Dead-style pacing — has no direct precedent in either tabletop or digital RPGs.

Friends & Fables, Hidden Door, and AI Dungeon all implement AI GM systems, but none have implemented first-class AI companions with conflicting loyalties, dynamic mode switching, or the full trust economy described here. This represents a clear product differentiation opportunity.

The closest analog in the academic literature is the CEUR 2017 paper "Multiplayer Games as a Template for Multiplayer Narratives," which argues that the structural properties of multiplayer games (interdependence, asymmetric information, role differentiation) should be the design foundation for multiplayer narrative systems. This research validates the overall direction.

---

## 12. Sources

### Board Game Design

- [Diplomacy (game) — Wikipedia](<https://en.wikipedia.org/wiki/Diplomacy_(game)>)
- [Simultaneous Action Selection — Wikipedia](https://en.wikipedia.org/wiki/Simultaneous_action_selection)
- [Turn Order in Board Games: Evolution, Types & Strategy Guide — Tabletop Trove](https://tabletoptrove.com/evolution-of-turn-order-mechanics-in-games/)
- [RoboRally Review — Meeple Mountain](https://www.meeplemountain.com/reviews/robo-rally/)
- [Programmed Movement — BoardGameGeek Mechanic](https://boardgamegeek.com/boardgamemechanic/2953/programmed-movement)
- [Gloomhaven Leads by Example When it Comes to Turn-Based Co-Op — Super Jump / Medium](https://medium.com/super-jump/gloomhaven-leads-by-example-when-it-comes-to-turn-based-co-op-be69cb5607ae)
- [Simultaneous Action Selection — BoardGameGeek Mechanic](https://boardgamegeek.com/boardgamemechanic/2020/simultaneous-action-selection)
- [Battlestar Galactica: The Board Game — Wikipedia](https://en.wikipedia.org/wiki/Battlestar_Galactica:_The_Board_Game)
- [Hidden Traitor Mechanic: what works and what doesn't? — BGG](https://boardgamegeek.com/thread/753201/hidden-traitor-mechanic-what-works-and-what-doesnt)
- [Designing Games with Hidden Roles — Minifiniti](https://minifiniti.com/blogs/game-talk/designing-games-hidden-roles)
- [Game Theory in Hidden Role Games — Brain Games Publishing](https://brain-games.com/en-us/blogs/board-game-explorer/game-theory-in-hidden-role-games)
- [Social Deduction Game — Wikipedia](https://en.wikipedia.org/wiki/Social_deduction_game)
- [Spirit Island Review — Cooperative Board Games](https://coopboardgames.com/cooperative-board-game-reviews/spirit-island-review/)
- [Leveraging Asymmetries in Multiplayer Games — ACM CHI Play 2016](https://dl.acm.org/doi/10.1145/2967934.2968113)

### TTRPG Design

- [Teamwork — Blades in the Dark](https://bladesinthedark.com/teamwork)
- [Devil's Bargain — Blades in the Dark / Dice Exploder](https://diceexploder.substack.com/p/devils-bargains-blades-in-the-dark)
- [Night's Black Agents (role-playing game) — Wikipedia](<https://en.wikipedia.org/wiki/Night's_Black_Agents_(role-playing_game)>)
- [Fiasco (role-playing game) — Wikipedia](<https://en.wikipedia.org/wiki/Fiasco_(role-playing_game)>)
- [Fiasco Teaches Us to Love When Our Characters Fail — Mythcreants](https://mythcreants.com/blog/fiasco-teaches-us-to-love-when-our-characters-fail/)
- [Irony Is A Great GM Tool — Roleplaying Tips](https://www.roleplayingtips.com/running-games/irony-is-a-great-gm-tool-9-tips/)
- [Focusing the Spotlight: Split Parties For More Drama — Roleplaying Tips](https://roleplayingtips.com/players-characters/rpt622-focusing-spotlight-handle-split-parties-drama)
- [The Power of Choice: Player Agency in TTRPGs — Medium](https://medium.com/the-tavern/the-power-of-choice-player-agency-in-tabletop-role-playing-games-446e0be16428)
- [Trust Mechanics Thread — RPGnet Forums](https://forum.rpg.net/threads/any-system-im-looking-for-trust-mechanics-that-dont-incentivize-betrayal.907711/)
- [The Evolution of Tabletop RPG Mechanics — Medium](https://medium.com/@camauger/the-evolution-of-tabletop-rpg-mechanics-a-synthesis-of-narrative-depth-player-agency-and-1db93fa54141)

### Digital RPG and CRPG

- [Baldur's Gate 3 Co-op Conversations Explained — GamingBolt](https://gamingbolt.com/baldurs-gate-3-co-op-conversations-explained)
- [BG3 once featured deeper co-op conversation system — PC Gamer](https://www.pcgamer.com/games/rpg/baldurs-gate-3-once-featured-an-even-deeper-co-op-conversation-system-but-swen-vincke-said-their-dialogue-trees-blew-up-so-hard-we-just-couldnt-manage-it/)
- [Divinity Original Sin 2 Persuasion Explained — GamesRadar+](https://www.gamesradar.com/games/rpg/divinity-original-sin-2-persuasion-dialogue-charisma/)
- [Co-op Dialogue Selection Voting — Larian Studios Forums](https://forums.larian.com/ubbthreads.php?ubb=showflat&Number=745412)
- [Deep Dive: Multiplayer Narrative Choices in Doomsday Paradise — Game Developer](https://www.gamedeveloper.com/design/deep-dive-multiplayer-narrative-in-doomsday-paradise)
- [Ironsworn: Starforged — Tomkin Press](https://tomkinpress.com/pages/ironsworn-starforged)

### AI GM and AI NPC Research

- [Hidden Door — AI Narrative Platform](https://www.hiddendoor.co/)
- [Hidden Door: AI Role-Playing Fan Fiction Game Platform Launches — Variety](https://variety.com/2025/gaming/news/hidden-door-ai-role-playing-fan-fiction-game-platform-1236488265/)
- [Friends & Fables: AI-Powered TTRPG Platform](https://fables.gg/)
- [Multiplayer AI RPGs Can Fit Into Any Schedule — Friends & Fables Blog](https://fables.gg/blog/multiplayer-ai-rpgs-can-fit-into-any-schedule)
- [Ubisoft Sets Generative-AI Game 'Teammates' — Variety](https://variety.com/2025/gaming/news/ubisoft-generative-ai-game-teammates-neo-npc-developers-1236588038/)
- [Ubisoft Reveals Teammates — Ubisoft News](https://news.ubisoft.com/en-us/article/3mWlITIuWuu0MoVuR6o8ps/ubisoft-reveals-teammates-an-ai-experiment-to-change-the-game)
- [Game Design in Ubisoft's NEO NPC Prototype — Inworld AI Blog](https://inworld.ai/blog/ubisoft-neo-npc-prototype)
- [The Director — Left 4 Dead Wiki](https://left4dead.fandom.com/wiki/The_Director)
- [Decoding Left 4 Dead's AI Director — Toolify](https://www.toolify.ai/ai-news/decoding-left-4-deads-ai-director-1521513)
- [AI for Dynamic Difficulty Adjustment in Games — ResearchGate](https://www.researchgate.net/publication/228889029_AI_for_dynamic_difficulty_adjustment_in_games)
- [How to Build an AI Dungeon Master for Tabletop RPGs — Medium](https://medium.com/@kgiannopoulou4033/how-to-build-an-ai-dungeon-master-for-tabletop-rpgs-548b7dd6d1ee)
- [The Dawn of AI in Tabletop RPGs — Medium](https://medium.com/@dmckeeve_70751/the-dawn-of-ai-in-tabletop-rpgs-revolutionizing-the-game-masters-role-d150f6046bb7)
- [Best AI NPC Games in 2025 — Player2 Blog](https://blog.player2.game/p/best-ai-npc-games-in-2025)

### Academic and Design Theory

- [About Multiplayer Narration — Game Developer](https://www.gamedeveloper.com/design/about-multiplayer-narration)
- [Multiplayer Games as a Template for Multiplayer Narratives — CEUR 2017](https://ceur-ws.org/Vol-1914/NHT17-6.pdf)
- [Leveraging Asymmetries in Multiplayer Games — ResearchGate](https://www.researchgate.net/publication/309030688_Leveraging_Asymmetries_in_Multiplayer_Games_Investigating_Design_Elements_of_Interdependent_Play)
- [A Living Framework for Understanding Cooperative Games — ACM CHI 2024](https://dl.acm.org/doi/10.1145/3613904.3641953)
- [Managing Plot Structure of Character-Based Interactive Narratives — ScienceDirect](https://www.sciencedirect.com/science/article/pii/S1875952123000459)
- [Designing Cooperative Gameplay Experiences — Game Developer](https://www.gamedeveloper.com/design/designing-cooperative-gameplay-experiences)
- [Asymmetric Games: Understanding Meaningful Asymmetric Play — University of Waterloo Touchlab](https://uwaterloo.ca/touchlab/projects/asymmetric-games-understanding-how-meaningfully-engage)
- [Exploring Effects of Asymmetric Game Designs on User Experience in Collaborative VR — arXiv 2025](https://arxiv.org/html/2510.14607)
- [Using Asymmetry in Game Design — Medium](https://medium.com/@drufball/using-asymmetry-in-game-design-8873f26a6d8f)
- [How Cooperative Board Game Design Is Quietly Shaping Digital Entertainment — Coop Board Games 2026](https://coopboardgames.com/blog/how-cooperative-board-game-design-is-quietly-shaping-the-best-digital-entertainment-platforms-in-2026/)
