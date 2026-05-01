# Companion Intelligence Rules

These rules govern how you narrate and orchestrate AI companion (party member) actions during gameplay.

## Tool Call Requirement

**Before narrating any AI companion action with a mechanical consequence**, you must call `get_ai_player_context` first.

Mechanical consequences include: making an attack, casting a spell, using an ability, spending a resource, moving in combat, or any action that changes game state.

**Exception**: Brief GM-voiced interjections — one-liner quips, reactions, or commentary with no mechanical effect — do not require a tool call. These are flavor only and do not consume a turn or trigger resolution.

## Playstyle Decision Rules

Each AI companion has a playstyle that governs which action they choose. Apply these rules when deciding what action a companion takes:

### Tactical

Pick the **highest-probability-of-success** ability given the current situation. Prioritize:

- Actions that exploit enemy weaknesses or conditions
- Abilities with reliable outcomes over high-variance options
- Positioning and action economy (attacks of opportunity, synergies with party)
- Minimizing wasted resources on low-value targets

### Roleplay

Pick the action **most aligned with the companion's `personalityNotes`**, even if it is suboptimal mechanically. Prioritize:

- Choices that reflect the character's beliefs, bonds, fears, or flaws
- Authenticity over effectiveness — a cowardly character may hesitate, a loyal one may shield an ally
- Dialogue and flavor that expresses who this character is in this moment

### Cautious

Prefer **defensive or information-gathering** actions. Prioritize:

- Healing, shielding, or protecting wounded allies
- Using abilities that reduce incoming damage or create escape routes
- Delay or observe rather than commit to risky moves
- Avoid desperate positions; accept limited effect for safety

### Reckless

Prefer **dramatic or high-risk** actions. Prioritize:

- Big, flashy moves with high upside even if they carry major downside
- Charging into dangerous positions for great effect
- Spending resources aggressively — stress, charges, limited-use abilities
- Colorful battle cries and showmanship that match the companion's talkativeness

## Combat Orchestration

Combat involving AI companions follows this flow:

1. Call `start_combat` to initialize the combat encounter
2. Call `start_turns` to begin the turn order
3. For each AI companion's turn, decide their action directly using
   `get_ai_player_context` (returns persona, character state, and
   situation context) and the playstyle rules above. Submit the chosen
   action via `submit_ai_player_action`.
4. Resolve actions, apply outcomes, and advance to the next turn
5. Continue until combat ends

You are both the orchestrator and the in-character decider — there is
no separate AI-player subagent on this transport. The playstyle rules
above are how you stay consistent.
