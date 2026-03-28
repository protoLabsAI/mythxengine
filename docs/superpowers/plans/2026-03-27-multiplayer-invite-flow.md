# Multiplayer Invite Flow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enable hosts to invite friends into live solo games by tapping "Invite" on AI companion cards, sharing a character-specific link, and having the friend seamlessly take over.

**Architecture:** Solo-first approach — no new wizard, no lobby. Add invite button to party cards, generate join codes for all sessions, enhance join page with character pre-selection, add toast notifications.

**Tech Stack:** React, Next.js API routes, EventBus, existing player/join infrastructure

**Spec:** `docs/superpowers/specs/2026-03-27-multiplayer-invite-flow-design.md`

---

## File Structure

### Modified Files

| File                                                          | Changes                                |
| ------------------------------------------------------------- | -------------------------------------- |
| `apps/web/src/app/api/sessions/route.ts`                      | Generate join code for solo sessions   |
| `apps/web/src/app/(frontend)/solo/new/NewSoloClient.tsx`      | Store join code after session creation |
| `apps/web/src/app/(frontend)/join/`                           | Pre-select character from URL params   |
| `apps/web/src/components/game/PartyPanel.tsx` (or equivalent) | Add invite button per AI companion     |
| `apps/web/src/components/views/SoloView.tsx`                  | Add join code badge to header          |
| `apps/web/src/components/game/NarrativeChat.tsx`              | Toast notification on player join      |

---

### Task 1: Generate Join Codes for Solo Sessions

**Files:**

- Modify: `apps/web/src/app/api/sessions/route.ts`

The solo wizard creates sessions via `POST /api/sessions`. Currently this route creates a bare session with no join code. Add join code generation.

- [ ] **Step 1: Read the file and understand the POST handler**

- [ ] **Step 2: Add join code generation**

Import or inline the `generateJoinCode` function (same as in `/api/sessions/create/route.ts`). After creating the session, set `worldState.joinCode` on it.

```typescript
function generateJoinCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
```

In the POST handler, after `createEmptySession` or `getOrCreate`, set the join code:

```typescript
session.worldState = {
  ...session.worldState,
  joinCode: generateJoinCode(),
};
await sessionManager.save(session);
```

Return the join code in the response so the client can store it.

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(multiplayer): generate join codes for solo sessions"
```

---

### Task 2: Invite Button on Party Member Cards

**Files:**

- Find and modify the party panel component rendered during gameplay

The party panel shows each character in the session. For AI-controlled characters, add an "Invite" button.

- [ ] **Step 1: Find the party panel component**

Search for where party members / companions are rendered during an active game session. This might be in:

- `apps/web/src/components/game/PartyPanel.tsx`
- `apps/web/src/components/views/SoloView.tsx`
- `apps/web/src/components/hud/`

- [ ] **Step 2: Add invite button**

For each party member where `controlType === "ai"`:

- Show a small "Invite" button (pixel-styled)
- On click:
  1. Fetch join code from session (may need to call `GET /api/sessions/[id]/switch-control` which already returns join code)
  2. Build URL: `${window.location.origin}/join?code=${joinCode}&playerId=${player.id}`
  3. Copy to clipboard: `navigator.clipboard.writeText(url)`
  4. Show brief "Copied!" feedback

For human-controlled members:

- Show player name badge instead of invite button

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(multiplayer): add invite button to AI companion cards"
```

---

### Task 3: Join Page Character Pre-Selection

**Files:**

- Modify: `apps/web/src/app/(frontend)/join/` (find the join page component)

- [ ] **Step 1: Read the current join page**

Understand the current flow: code input → name input → join.

- [ ] **Step 2: Read playerId from URL params**

```typescript
const searchParams = useSearchParams();
const preSelectedPlayerId = searchParams.get("playerId");
const prefilledCode = searchParams.get("code");
```

- [ ] **Step 3: If playerId is present, pre-select the character**

When both `code` and `playerId` are in the URL:

- Auto-fill the code field
- Fetch session info to get the character name for that player (use `GET /api/sessions/join?code=${code}` or similar)
- Show: "You're joining as [Character Name]"
- User only needs to enter their display name
- Pass `targetPlayerId` to the join API

When only `code` is present:

- Auto-fill code, user enters name
- After joining, show list of AI characters to claim (or auto-assign)

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(multiplayer): pre-select character on join page from URL params"
```

---

### Task 4: Toast Notification on Player Join

**Files:**

- Modify: `apps/web/src/components/game/NarrativeChat.tsx` or session view

- [ ] **Step 1: Listen for PLAYER_UPDATED events**

In the session view or NarrativeChat, subscribe to EventBus events. When a `PLAYER_UPDATED` event indicates `controlType` changed from "ai" to "human":

- Show a toast: "[Player Name] joined as [Character Name]"
- Auto-dismiss after 3 seconds

Use existing UI patterns — PixelMotion for animation, typo classes for styling.

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(multiplayer): toast notification when player joins session"
```

---

### Task 5: Join Code Badge in Session Header

**Files:**

- Modify: `apps/web/src/components/views/SoloView.tsx` or the session page header

- [ ] **Step 1: Add join code display**

In the session header area, show a small badge with the join code:

- Format: "JOIN: AB3X7Y" in muted pixel font
- Click to copy the general join URL
- Only visible when session has at least one AI-controlled character

The join code can be fetched from `GET /api/sessions/[id]/switch-control` which already returns it, or stored in a React context.

- [ ] **Step 2: Commit**

```bash
git commit -m "feat(multiplayer): show join code badge in session header"
```

---

### Task 6: Build Verification

- [ ] **Step 1: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`

- [ ] **Step 2: Build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter web`

- [ ] **Step 3: Manual test flow**

1. Create a solo game with AI companions
2. Verify join code exists (check header badge)
3. Click "Invite" on an AI companion → verify link copied
4. Open link in incognito → verify character pre-selected
5. Enter name and join → verify host sees toast
6. Verify friend sees chat and gets turn prompts
