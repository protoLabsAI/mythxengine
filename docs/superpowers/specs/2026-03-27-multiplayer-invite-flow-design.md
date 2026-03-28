# Solo-First Multiplayer with Mid-Game Invite

## Problem

Multiplayer building blocks exist (player system, turn coordination, join API, control toggle) but there's no cohesive "invite a friend" experience. The only way to get a friend into a game is to manually share a join code and toggle AI/human control — feels like a hack.

## Solution

Add an invite flow directly to the party panel during gameplay. Host taps "Invite" on any AI companion, gets a character-specific link, friend opens it and takes over. No new pages, no lobby, no wizard changes.

## Flow

```
Host playing solo with AI companions
  ↓
Host taps "Invite" on The Grafted's card
  ↓
Link copied: /join?code=AB3X7Y&playerId=player-123
  ↓
Friend opens link → sees "Join as The Grafted"
  ↓
Friend enters name → POST /api/sessions/join { code, name, targetPlayerId }
  ↓
Server: switches player controlType from "ai" to "human"
  ↓
Host sees toast: "Kai joined as The Grafted"
  ↓
Game continues — friend gets action prompts on their turn
```

## Changes

### 1. Ensure Join Codes on Solo Sessions

**File:** `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx`

The solo wizard creates sessions via `POST /api/sessions/create` which generates join codes. Verify this is the case — if solo sessions bypass `/api/sessions/create` and create sessions directly, we need to generate a join code during solo session creation.

**Check:** Does the current solo flow call `/api/sessions/create` or create sessions a different way?

### 2. Party Panel Invite Button

**File:** `apps/web/src/components/solo-wizard/` or wherever party member cards are rendered during gameplay.

For each AI-controlled party member card, add:

- "Invite" button (small, unobtrusive)
- On click: build URL `${window.location.origin}/join?code=${joinCode}&playerId=${player.id}`
- Copy to clipboard via `navigator.clipboard.writeText()`
- Show "Copied!" toast/feedback for 2 seconds
- When player is human-controlled, replace "Invite" with player name badge

**Data needed:** The session's join code must be accessible from the party panel. Either:

- Fetch from session state (`worldState.joinCode`)
- Or from a new `GET /api/sessions/[id]` field
- Or from the existing `GET /api/sessions/[id]/switch-control` which returns the join code

### 3. Join Page Pre-Select Character

**File:** `apps/web/src/app/(frontend)/join/`

Current join page has a code input + name field. Add:

- Read `playerId` from URL search params
- If `playerId` present:
  - Fetch session info to get character name for that player
  - Show "You're joining as [Character Name] ([Archetype])"
  - Skip character selection — pass `targetPlayerId` directly to join API
- If no `playerId`:
  - Show list of AI-controlled characters to pick from
  - User selects one, then proceeds with `targetPlayerId`

### 4. Toast Notification on Player Join

**File:** `apps/web/src/components/game/NarrativeChat.tsx` or session view

Listen for `PLAYER_UPDATED` events where `controlType` changes from "ai" to "human":

- Show toast: "[Player Name] joined as [Character Name]"
- Auto-dismiss after 3 seconds
- Use existing PixelMotion animation

### 5. Header Join Code Badge

**File:** `apps/web/src/components/views/SoloView.tsx` or session header

Small badge in the page header showing the session join code:

- Format: "CODE: AB3X7Y" in muted text
- Click to copy full join URL
- Only visible when session has AI-controlled characters (no point inviting if all slots are human)

## Backend

### Existing (no changes needed):

- `POST /api/sessions/join` — already supports `targetPlayerId` to take over AI player
- `POST /api/sessions/[id]/switch-control` — already switches controlType
- `GET /api/sessions/[id]/switch-control` — already returns player list + join code
- EventBus `PLAYER_UPDATED` — already emitted on player changes

### Verify:

- Solo sessions have join codes (generated during creation)
- Join API correctly switches AI → human when `targetPlayerId` is provided
- PLAYER_UPDATED event includes enough info for toast (player name, character name, controlType)

## Non-Goals

- Multiplayer lobby / waiting room
- Pre-game character assignment
- Multiplayer-specific session wizard
- Voice/video chat
- More than 4 players

## Dependencies

- Existing: Player tools, join API, switch-control API, EventBus, party panel
- New: invite button UI, join page character pre-select, toast notification
