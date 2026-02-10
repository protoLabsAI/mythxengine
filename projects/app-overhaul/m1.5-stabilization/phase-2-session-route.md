# M1.5 Phase 2: Session Route → SoloView

**Duration**: 4-5 days
**Dependencies**: Phase 1 complete (set_stage fixed, events consolidated)
**Parallel Work**: Items 3-4 sequential, items 5-6 can parallel after 4

---

## Overview

Switch the main game session route from GMView (chat-centric) to SoloView (stage-centric). Wire the CommandBar to the agent. Add auto-start mechanism so the game begins immediately without user input.

---

## Item 3: Extract SoloSessionContent into Shared Component

### Problem

The solo route at `apps/web/src/app/(frontend)/solo/[sessionId]/Client.tsx` has a `SoloSessionContent` component (lines ~87-163) that:
- Resolves `characterId` from `GameState` (finds first non-NPC character)
- Builds `aiParty` list from remaining characters
- Handles `onAction` and `onQuickAction` callbacks
- Passes everything to `SoloView`

The session route at `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx` uses `ViewRouter` with `viewRole="gm"` and has none of this logic. `SoloView` requires a `characterId` prop (required, not optional).

### Tasks

- [ ] Extract `SoloSessionContent` from the solo route into a shared component at `apps/web/src/components/views/SoloSessionContent.tsx`
- [ ] Accept `worldId` as a prop (solo route hardcodes `"solo"`, session route has real worldId)
- [ ] Accept `sessionId` as a prop
- [ ] Handle the no-character-yet case: when `GameState` has no characters (new session before character creation), render a loading/welcome stage instead of crashing
- [ ] Keep the `characterId` resolution logic (find first non-NPC character)
- [ ] Keep the `aiParty` list building logic
- [ ] Export for use in both routes

### Files to Modify

- `apps/web/src/components/views/SoloSessionContent.tsx` — NEW shared component
- `apps/web/src/app/(frontend)/solo/[sessionId]/Client.tsx` — import shared component

### Files for Reference

- `apps/web/src/components/views/SoloView.tsx` — props interface
- `apps/web/src/contexts/GameStateContext.tsx` — GameState shape

---

## Item 4: Session Route Renders SoloView Layout

### Problem

The session route at `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx` line 82 has `viewRole="gm"` hardcoded, which renders `GMView` (chat-centric). Need to switch to the extracted `SoloSessionContent` component.

### Tasks

- [ ] Replace `<ViewRouter viewRole="gm" ...>` with `<SoloSessionContent sessionId={sessionId} worldId={worldId} />`
- [ ] Ensure the `GameSessionLayout` wrapper (already uses `GameViewport` with retro preset) stays in place
- [ ] The chat component should be passed to `SoloView` for the collapsible OOC drawer
- [ ] Label the chat drawer header as "OOC Chat" or "Out of Character"
- [ ] Set the drawer to default-collapsed (`defaultOpen={false}`)
- [ ] Deprecate or redirect the standalone `/solo/[sessionId]` route to the main session route
- [ ] Verify: session page renders SoloView with center stage, status rail, and collapsible OOC drawer

### Files to Modify

- `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx` — swap ViewRouter for SoloSessionContent
- `apps/web/src/components/views/SoloView.tsx` — ensure OOC label on drawer header

---

## Item 5: Wire CommandBar → Agent

### Problem

`SoloView` renders a `CommandBar` at the bottom of the main stage area. The `onAction` callback in the solo route is a `console.log` stub with a `setTimeout` fake. Player actions from the command bar never reach the agent.

### Tasks

- [ ] In `SoloSessionContent`, wire `onAction` to send a structured player action to the agent:
  - Option A: Send via CopilotKit agent message channel with `[PLAYER:ACTION] {action}` prefix
  - Option B: Call `submit_player_action` tool directly via API, then trigger agent processing
  - **Recommended**: Option A — simpler, the agent receives the action as a message and processes it naturally
- [ ] Wire `onQuickAction` to map to appropriate behaviors:
  - "Attack" → if in combat, send `[PLAYER:ACTION] attack` to trigger `CHOOSE_COMBAT_ACTION` interrupt from agent
  - "Defend" → similar combat action mapping
  - "Item" → toggle inventory panel
  - "Move" → send movement action
- [ ] Ensure the CommandBar input field sends to the agent (not to OOC chat)
- [ ] Test: typing in CommandBar triggers agent response via stages/interrupts
- [ ] Test: quick action buttons trigger appropriate game responses

### Files to Modify

- `apps/web/src/components/views/SoloSessionContent.tsx` — wire callbacks
- `apps/web/src/components/views/SoloView.tsx` — verify CommandBar prop passing

### Files for Reference

- `apps/web/src/components/stage/CommandBar.tsx` — CommandBar component interface
- `apps/web/src/hooks/use-rpg-agent.ts` — agent messaging hook

---

## Item 6: Auto-Start Mechanism

### Problem

The LangGraph graph only runs in response to user messages. The agent cannot self-initiate an opening scene. When a player loads a session, they see a blank stage and have to type something in chat to trigger the agent.

### Tasks

- [ ] After session initialization completes (GameState loaded, WebSocket connected), automatically send a system message to the agent:
  - New session (no characters, no session notes): `[SYSTEM:START] new_session=true worldPackId={id}`
  - Continued session (has characters, has state): `[SYSTEM:START] continued_session=true sessionId={id}`
- [ ] The message should be sent via `runAgentWithContext()` from `useRpgAgent`
- [ ] Add a loading state in MainStage while the agent processes the start message (e.g., show the Welcome stage with "Loading..." or a thematic loading animation)
- [ ] The agent's response to `[SYSTEM:START]` should be a `set_stage` call — this is enforced by prompt changes in Phase 3, but the mechanism must exist now
- [ ] Prevent duplicate start messages (use a ref to track if start was sent)
- [ ] Test: loading a new session shows narrative opening without user input
- [ ] Test: loading a continued session shows recap without user input

### Files to Modify

- `apps/web/src/components/views/SoloSessionContent.tsx` — auto-start logic
- `apps/web/src/hooks/use-rpg-agent.ts` — may need `sendSystemMessage` helper

### Files for Reference

- `packages/agents/src/graph/builder.ts` — how the agent processes messages
- `apps/web/src/contexts/GameStateContext.tsx` — session initialization state

---

## Verification Commands

```bash
pnpm tsgo --noEmit
pnpm test
pnpm build
```

## Handoff Checklist

- [ ] Session route renders SoloView with MainStage center, status rail left, OOC drawer right
- [ ] OOC drawer is labeled and default-collapsed
- [ ] CommandBar actions reach the agent
- [ ] Game auto-starts on session load (no user input needed)
- [ ] No-character-yet case handled gracefully
- [ ] No TypeScript errors
- [ ] All existing tests pass
