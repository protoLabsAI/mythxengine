# Multiplayer Turn Routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When turns are active, the agent automatically routes between human players (request input + wait) and AI companions (delegate to ai-player subagent + submit action), creating a working multiplayer turn loop.

**Architecture:** The fix is primarily in prompts and tool wiring — no new tools needed. The turn tools already exist and work correctly; they just aren't exposed to the agent or documented in its prompts. We add them to the active tool set, add turn routing instructions to the gameplay prompt, and ensure the agent knows to check `controlType` before acting.

**Tech Stack:** Prompt engineering (markdown), TypeScript (active-tools.ts)

---

### Task 1: Add Turn Coordination Tools to Active Tool Set

**Files:**

- Modify: `apps/web/src/lib/active-tools.ts`

The turn tools exist in the shared tools package but aren't included in ANY game phase. The agent literally cannot call them.

- [ ] **Step 1: Add turn tools to the exploration phase (which maps to gameplay)**

In `apps/web/src/lib/active-tools.ts`, add to the `exploration` phase tools array:

```typescript
// Turn coordination (multiplayer)
"start_turns",
"get_current_turn",
"advance_turn",
"end_turns",
"request_player_input",
"submit_player_action",
"get_ai_player_context",
"submit_ai_player_action",
```

Also add to the `combat` phase tools array (turns are used in combat too):

```typescript
// Turn coordination (multiplayer)
"start_turns",
"get_current_turn",
"advance_turn",
"end_turns",
"request_player_input",
"submit_player_action",
"get_ai_player_context",
"submit_ai_player_action",
```

- [ ] **Step 2: Verify tools are registered in the shared tools registry**

Run: `grep -c "advance_turn\|request_player_input\|submit_ai_player_action" packages/tools/src/index.ts`

Expected: at least 3 matches confirming the tools are exported.

- [ ] **Step 3: Type check**

Run: `npx tsc --noEmit -p apps/web/tsconfig.json`

Expected: Clean (no errors)

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/active-tools.ts
git commit -m "feat: add turn coordination tools to active gameplay tool set"
```

---

### Task 2: Add Turn Routing Instructions to Gameplay Prompt

**Files:**

- Modify: `packages/prompts/src/raw/deep-agent/phase-gameplay.md`

The gameplay prompt has zero guidance on turns or multiplayer. The agent doesn't know how to route between human and AI players.

- [ ] **Step 1: Add multiplayer turn routing section**

Add the following section after the "## Stress Mechanics" section and before "## Fail Forward Reminders" in `packages/prompts/src/raw/deep-agent/phase-gameplay.md`:

```markdown
## Multiplayer Turn Routing

When a session has multiple players (human + AI companions), use turn coordination to give each character a moment to act.

### Starting Turns

Call `start_turns` when structured turn-taking is needed (combat, tense negotiations, time-sensitive scenes). Free-form play does not require turns.

### The Turn Loop

After each player's action is resolved, call `advance_turn`. The result tells you the **next player's `controlType`**. Route accordingly:

**If `controlType === "human"`:**

1. Narrate the scene from their character's perspective
2. Call `request_player_input` with a prompt describing the situation and any obvious choices
3. **STOP and wait** — the human player will respond via chat or the action form
4. When they respond, resolve their action, then `advance_turn` again

**If `controlType === "ai"`:**

1. Call `get_ai_player_context` to gather the AI companion's persona, character state, and situation
2. Decide what the AI companion would do based on their `aiPersona.playstyle`:
   - **tactical**: highest-probability-of-success action
   - **roleplay**: most in-character action, even if suboptimal
   - **cautious**: defensive, risk-averse action
   - **reckless**: bold, dramatic, high-impact action
3. Call `submit_ai_player_action` with the action and reasoning
4. Narrate the AI companion's action in third person
5. Resolve the action (roll if needed), then `advance_turn` again

### Key Rules

- **Never skip a player's turn** — every player in the turn order gets to act
- **Never auto-play for human players** — always `request_player_input` and wait
- **AI companions act immediately** — don't wait for external input, decide for them
- **Check `controlType` every turn** — it can change mid-session (the GM can toggle AI/Player)
- **End turns** with `end_turns` when structured turn-taking is no longer needed (combat ends, scene relaxes)
```

- [ ] **Step 2: Build prompts package**

Run: `pnpm --filter @mythxengine/prompts build`

Expected: Build success, raw prompts copied to dist.

- [ ] **Step 3: Commit**

```bash
git add packages/prompts/src/raw/deep-agent/phase-gameplay.md
git commit -m "feat: add multiplayer turn routing instructions to gameplay prompt"
```

---

### Task 3: Add Player List Context to System Prompt

**Files:**

- Modify: `packages/prompts/src/raw/deep-agent/system.md`

The agent needs to know about the turn tools and the ai-player subagent delegation pattern.

- [ ] **Step 1: Add turn tools to the Available Tools section**

In `packages/prompts/src/raw/deep-agent/system.md`, find the "### Subagents" section (around line 105) and add turn tools before it:

```markdown
### Turn Coordination Tools

- `start_turns` - Begin structured turn-taking (combat, tense scenes)
- `get_current_turn` - Check whose turn it is
- `advance_turn` - Move to next player (returns their name + controlType)
- `end_turns` - Return to free-form play
- `request_player_input` - Ask a HUMAN player to act (blocks until they respond)
- `submit_player_action` - Record a human player's chosen action
- `get_ai_player_context` - Get AI companion's persona, character, and situation context
- `submit_ai_player_action` - Record an AI companion's decided action
```

- [ ] **Step 2: Update Subagents section to clarify ai-player usage**

Update the existing Subagents section to be more explicit:

```markdown
### Subagents

Use the `task` tool to delegate to specialized subagents:

- **deep-roleplay**: For pivotal NPC moments requiring dramatic performance.
- **ai-player**: For AI companion decisions during turn-based play. Delegates the decision to a separate agent that thinks in-character. Call this when you want richer, more deliberate AI companion actions (boss fights, critical moments). For routine actions, you can decide directly using `get_ai_player_context` + `submit_ai_player_action`.
```

- [ ] **Step 3: Build prompts package**

Run: `pnpm --filter @mythxengine/prompts build`

- [ ] **Step 4: Commit**

```bash
git add packages/prompts/src/raw/deep-agent/system.md
git commit -m "feat: add turn coordination tools and routing docs to system prompt"
```

---

### Task 4: Verify End-to-End (Manual Test)

No code changes — verification that the chain works.

- [ ] **Step 1: Start a session with AI companions**

Create a new solo adventure with 1-2 AI party members. Start playing.

- [ ] **Step 2: Enter combat or a tense scene**

Type something that triggers structured turns (e.g., "Let's fight" or encounter enemies).

- [ ] **Step 3: Verify turn routing**

Watch the agent's behavior:

- Does it call `start_turns`?
- When it's an AI companion's turn, does it call `get_ai_player_context` → `submit_ai_player_action`?
- When it's the human player's turn, does it call `request_player_input` and wait?
- Does it call `advance_turn` after each action?

- [ ] **Step 4: Test the toggle**

Open the PARTY tab, flip an AI companion to Player. On their next turn, the agent should `request_player_input` instead of auto-deciding.

---

## Files Changed Summary

| File                                                    | Change                                                                |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/web/src/lib/active-tools.ts`                      | Add 8 turn coordination tools to exploration + combat phases          |
| `packages/prompts/src/raw/deep-agent/phase-gameplay.md` | Add "Multiplayer Turn Routing" section with controlType routing logic |
| `packages/prompts/src/raw/deep-agent/system.md`         | Add turn tools to Available Tools, update Subagents docs              |
