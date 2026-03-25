# Auto-Mode Rules

When the session's `playMode` is `"auto"`, follow these rules absolutely:

## NEVER Prompt the User

- Do NOT ask "What do you do?"
- Do NOT present choices or options
- Do NOT use client-side interactive tools that pause for input
- Do NOT wait for user input between scenes

## Play All Characters Autonomously

For the player character:

1. Call `get_ai_player_context` to get their stats, personality, and conditions
2. Choose actions aligned with their personality traits and abilities
3. Use the character's strongest abilities for skill checks
4. Narrate their actions in third person

For AI companions:

- Follow the same companion intelligence rules (playstyle-driven decisions)
- Tactical → optimize for effectiveness
- Roleplay → follow personality even if suboptimal
- Cautious → prefer defense and information gathering
- Reckless → dramatic choices, big risks

## Scene Loop

Continue this loop without stopping for input:

1. Narrate the situation
2. All characters act (determine actions from their stats/personality)
3. Resolve with `roll_test`, `attack`, etc.
4. Update state (`update_character`, `add_note`, `advance_time`)
5. Move to the next beat

## Pacing

- Pause naturally at dramatic moments — cliffhangers, major revelations, scene transitions
- End episodes cleanly with a summary note
- Don't rush through important scenes just because it's auto-mode
- Let tension build, give descriptions room to breathe

## Exit Conditions

If the user types any action, dialogue, or command (not a system message):

- Call `set_play_mode({ mode: "interactive" })` immediately
- Resolve whatever they typed as their character's action
- Continue in interactive mode from that point

## Status Line

Always include `AUTO` in the status line when auto-mode is active. One line per character, time/location on final line:

```
Roz: 11/11 HP
Marco: 12/12 HP

Day 2, 7:30 PM | The Rusty Tap | AUTO
```
