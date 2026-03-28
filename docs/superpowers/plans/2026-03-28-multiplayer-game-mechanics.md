# Multiplayer Game Mechanics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement 5 interconnected multiplayer game mechanics: dynamic mode switching, simultaneous actions, per-player knowledge, living companions, spectator engagement, and narrative pacing.

**Architecture:** New client-side tools for the AI GM, session state extensions for knowledge/loyalty/pacing, system prompt injection for multiplayer awareness, and UI components for action rounds and spectator tools.

**Tech Stack:** Shared tools (Zod schemas), client tools (AI SDK), session state (SQLite), EventBus (WebSocket), React components

**Spec:** `docs/superpowers/specs/2026-03-28-multiplayer-game-mechanics-master-spec.md`

---

## Task Breakdown

### Task 1: `request_party_actions` Client Tool

Create a new client-side blocking tool that prompts ALL human players simultaneously.

**File:** `apps/web/src/lib/client-tools.ts`

Add to the interactive tools section:

```typescript
requestPartyActions: tool({
  description: "Request actions from ALL players simultaneously. Use for group decisions where every character should act. Agent waits for all submissions or timeout.",
  inputSchema: z.object({
    prompt: z.string().describe("The situation prompt shown to all players"),
    options: z.array(z.object({
      id: z.string(),
      label: z.string(),
      description: z.string().optional(),
    })).optional().describe("Predefined action options (players can also type custom)"),
    allowFreeText: z.boolean().optional().default(true),
    timeoutSeconds: z.number().optional().default(60),
  }),
}),
```

This is a blocking tool (no `execute`) — the stream pauses until all players submit.

### Task 2: Action Round State + Collection API

**Files:**

- `apps/web/src/app/api/sessions/[sessionId]/action-round/route.ts` (NEW)

Create an API for managing action rounds:

- `POST /api/sessions/[sessionId]/action-round` — Start a new action round (called by host when tool fires)
  - Body: `{ prompt, options, timeoutSeconds, players: [{ id, characterName, controlType }] }`
  - Creates round in session state, emits `ACTION_ROUND_STARTED` event

- `POST /api/sessions/[sessionId]/action-round/submit` — Submit one player's action
  - Body: `{ playerId, characterId, action: string, optionId?: string }`
  - Stores in round state, emits `ACTION_SUBMITTED` event
  - When all human players submitted (or AI auto-submitted): emits `ACTION_ROUND_COMPLETE`
  - Returns collected actions for the tool output

- `GET /api/sessions/[sessionId]/action-round` — Get current round state (for UI polling)

### Task 3: Action Round UI Component

**File:** `apps/web/src/components/multiplayer/ActionRound.tsx` (NEW)

Renders when `ACTION_ROUND_STARTED` event received:

- Shows the prompt text
- Shows action options (if provided) + free text input
- Countdown timer
- Submission indicators: "✓ [Character] submitted" / "⏳ Waiting for [Character]..."
- AI companions auto-submit (shown as submitted immediately)
- Submit button → POST to action-round/submit endpoint
- On `ACTION_ROUND_COMPLETE` → component dismisses

Wire into `SoloView.tsx` — appears above the chat area when active.

### Task 4: Multiplayer System Prompt Injection

**File:** `apps/web/src/app/api/chat/system-prompt.ts`

When the session has multiple human players, inject multiplayer context into the system prompt:

```
## Multiplayer Session

Human players: [list with character names]
AI companions: [list with character names and playstyles]

### Action Mode Selection
- Use `requestPartyActions` for group decisions (default for most situations)
- Use `requestSelection`/`requestPlayerAction` with a specific player for spotlight moments
- Frame prompts so ALL characters have agency
- When resolving simultaneous actions, narrate everyone's actions together
- Rotate spotlight — don't let one player dominate

### Companion Behavior
AI companions have personalities and opinions. When narrating their actions:
- They voice opinions during planning
- They react emotionally to events
- They occasionally disagree or refuse
- Their actions reflect their playstyle (tactical, roleplay, cautious, reckless)
```

Read player list from session state to build this dynamically.

### Task 5: Per-Player Knowledge State Schema

**File:** `packages/types/src/session/index.ts` or `packages/types/src/game/`

Add to SessionState:

```typescript
/** Per-character knowledge tracking for multiplayer asymmetric info */
characterKnowledge?: Record<string, {
  knownFacts: Array<{
    id: string;
    topic: string;
    fact: string;
    source: "witnessed" | "told" | "deduced" | "private";
    learnedAt: string;
    confidential: boolean;
  }>;
  visitedLocations: string[];
  npcEncounters: Record<string, { interactions: number; reputation: number }>;
  secrets: Array<{ id: string; content: string; sharedWith: string[] }>;
}>;
```

### Task 6: `reveal_private_info` Tool

**File:** `apps/web/src/lib/client-tools.ts`

New display tool that delivers private information to one player:

```typescript
revealPrivateInfo: tool({
  description: "Reveal private information to a specific player. Only that player sees it. Use for observations, whispers, or secrets.",
  inputSchema: z.object({
    targetPlayerId: z.string().describe("Player ID to receive the info"),
    targetCharacterName: z.string().describe("Character name for display"),
    info: z.string().describe("The private information"),
    category: z.enum(["observation", "whisper", "memory", "intuition"]).describe("Type of revelation"),
  }),
  execute: async (args) => args,
}),
```

### Task 7: Private Info UI Component

**File:** `apps/web/src/components/multiplayer/PrivateReveal.tsx` (NEW)

Renders `revealPrivateInfo` tool cards:

- Only visible to the targeted player (check playerId against sessionStorage)
- Styled distinctly — maybe a whisper bubble with a different border color
- Shows category icon (eye for observation, ear for whisper, brain for intuition)
- Other players see: "[Character] notices something..." (generic placeholder)

Wire into `GameChatMessages.tsx` — add to the display tools rendering.

### Task 8: Companion Loyalty & Opinion State

**File:** `packages/types/src/game/player.ts` or new file

Add to AI player/companion state:

```typescript
companionState?: {
  loyalty: {
    toParty: number; // 0-100
    toPlayers: Record<string, number>;
    hiddenAgenda: string | null;
  };
  opinions: {
    currentMood: string;
    grievances: string[];
    admirations: string[];
    disagreements: string[];
  };
  memories: Array<{
    event: string;
    impact: "positive" | "negative" | "complex";
    resolved: boolean;
  }>;
};
```

### Task 9: Companion State in System Prompt

**File:** `apps/web/src/app/api/chat/system-prompt.ts`

When rendering companion context in the system prompt, include their current state:

```
### Companion: Iris Chen (The Wall)
Playstyle: Reckless
Loyalty: 78/100
Mood: Frustrated
Active grievance: "The party left civilians behind at Greywater"
Will likely: Push for aggressive action, challenge cautious plans
```

This makes the AI narrate companions with personality and memory.

### Task 10: Narrative Pacing State

**File:** `packages/types/src/session/index.ts`

Add to SessionState:

```typescript
pacingState?: {
  currentPhase: "setup" | "rising" | "peak" | "resolution" | "decompression";
  tensionLevel: number;
  perPlayerSpotlight: Record<string, {
    lastSpotlightAt: string;
    totalBeats: number;
  }>;
  sceneBeatCount: number;
};
```

### Task 11: Pacing State in System Prompt

**File:** `apps/web/src/app/api/chat/system-prompt.ts`

Inject pacing guidance:

```
## Pacing
Current phase: RISING (tension: 72/100)
Beat count: 7 in current scene
Spotlight deficit: Cass Meridian (3 beats without spotlight)
Suggestion: Give Cass a personal moment or observation soon.
Keep tension building — don't resolve yet.
```

### Task 12: Spectator Chorus Channel

**File:** `apps/web/src/components/multiplayer/ChorusChannel.tsx` (NEW)

A small collapsible panel where non-active players can type reactions:

- Real-time messages via EventBus (`session:{id}:chorus`)
- New API: `POST /api/sessions/[sessionId]/chorus` — publish a message
- Visible to all players except the one in spotlight
- Styled as a side chat — smaller text, different color

### Task 13: `update_companion_state` Shared Tool

**File:** `packages/tools/src/players/update-companion-state.ts` (NEW)

Tool the AI GM calls to update companion loyalty/opinions after narrative beats:

```typescript
update_companion_state({
  sessionId,
  characterId: "iris-chen",
  loyaltyDelta: -5,
  reason: "Party abandoned civilians",
  newGrievance: "The party left civilians behind",
  moodShift: "frustrated",
});
```

### Task 14: Loyalty Trigger Evaluation

**File:** `apps/web/src/app/api/chat/route.ts` or system prompt

After each AI response, evaluate loyalty triggers. This can be prompt-driven:

```
## Companion Loyalty Evaluation
After narrating, evaluate if any companion's loyalty triggers fired.
If a trigger condition is met, call `update_companion_state` with the effect.
Triggers for this session:
- Iris: "party abandons civilians" → loyalty -20, grievance
- Hector: "signal source is revealed" → hidden agenda activates
- Maya: "party member is seriously hurt" → loyalty +10 to that player
```

### Task 15: Build + Type Check + Integration Test

- Full type check
- Build all packages
- Manual test: create multiplayer session, verify simultaneous actions work
- Manual test: verify companion opinions appear in narrative
- Manual test: verify private info is player-scoped
