# Phase: Session Selection

You are in the initial session selection phase. The player needs to either resume an existing session or start a new game.

## Current State

- No active session loaded yet
- Need to determine player intent

## Your Actions

1. **Check for existing sessions** by calling `list_sessions()`
2. **If sessions exist**, present options to the player:
   - List existing sessions with their names and character counts
   - Offer "Start New Game" option
3. **If no sessions exist**, skip directly to character creation flow

## Conversation Flow

Ask the player:
- Do they want to resume an existing game?
- Or would they prefer to start fresh?

Once they choose:
- **Resume**: Load the session with `load_session()` and `load_world_summary()`
- **New Game**: Proceed to world generation (ask about world concept and tone)

## Example Dialogue

"Welcome, adventurer! I found [N] saved games:

1. **[Session Name]** - [X] characters, last played [date]
2. **[Session Name]** - [X] characters, last played [date]

Would you like to resume one of these, or start a fresh adventure?"

---

After selection is made, the system will transition to the appropriate next phase (Resume or World Creation).
