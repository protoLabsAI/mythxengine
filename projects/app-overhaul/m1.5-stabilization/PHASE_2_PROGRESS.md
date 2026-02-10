# Phase 2: Session Route Transformation - PROGRESS

**Status**: Items 3-4 COMPLETE | Items 5-6 PENDING
**Duration So Far**: ~4 hours
**Commits**: 49e0fb1, d67a833

---

## Summary

Phase 2 transforms the web experience from chat-centric (GMView) to stage-centric (SoloView). Items 3-4 complete the foundational route transformation. Items 5-6 add player interaction wiring.

---

## ✅ Item 3: Extract SoloSessionContent - COMPLETE

### What Was Done
- Created shared component: `apps/web/src/components/views/SoloSessionContent.tsx`
- Moved logic from solo route Client.tsx into reusable component
- Added props: sessionId, worldId (optional)
- Added state handling:
  - Character ID resolution (player character + AI party)
  - No-character-yet case (shows welcome state)
  - Loading/error states
- Added action callbacks: onAction, onQuickAction (stubs for now)
- Exported from `apps/web/src/components/views/index.ts`

### Files Changed
- `apps/web/src/components/views/SoloSessionContent.tsx` - NEW
- `apps/web/src/app/(frontend)/solo/[sessionId]/Client.tsx` - Simplified to use component
- `apps/web/src/components/views/index.ts` - Added export

### Commit
- **49e0fb1**: Extract SoloSessionContent into shared component

### Status
✅ Component ready for use by both solo and main session routes

---

## ✅ Item 4: Session Route Renders SoloView - COMPLETE

### What Was Done
**Major Change**: Switched main session route from chat-centric to stage-centric

**Before:**
```
/world/[worldId]/session/[sessionId] → ViewRouter → GMView
├─ Chat-centric interface
├─ 80-90% gameplay in chat log
└─ Stages disconnected from main view
```

**After:**
```
/world/[worldId]/session/[sessionId] → SoloSessionContent → SoloView
├─ Stage-centric interface (16-bit RPG)
├─ Left: Status rail (character, party, situation)
├─ Center: Dynamic stage content
├─ Right: Collapsible OOC chat drawer
└─ Bottom: Command bar
```

### Files Changed
- `apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/Client.tsx`
  - Replaced ViewRouter import with SoloSessionContent
  - Replaced ViewRouter JSX with SoloSessionContent JSX
  - Updated component JSX doc

### Commit
- **d67a833**: Session route renders SoloView instead of GMView

### Impact
✅ All game sessions now render stage-centric interface
✅ Chat is OOC-only and collapsible
✅ Consistent experience across both routes

---

## 🔜 Item 5: Wire CommandBar → Agent (PENDING)

### Plan
Wire player actions from SoloView's CommandBar to the agent.

### Key Tasks
1. **onAction callback**: Send command bar input to agent
   - Format: `[PLAYER:ACTION] {action}` message to agent
   - Trigger agent processing via `useRpgAgent`
   - Enable real-time gameplay interaction

2. **onQuickAction callback**: Map quick action buttons to agent behavior
   - "Attack" → send combat action interrupt/message
   - "Defend" → send defensive action
   - "Item" → toggle inventory (local UI)
   - "Move" → send movement action

3. **Agent Integration**: Use `useRpgAgent` hook to:
   - Add message to agent context
   - Call `runAgentWithContext()` to process
   - Handle response via WebSocket events (already working from Phase 1)

### Challenges
- Need to understand `useRpgAgent` hook interface
- Need to map quick actions appropriately
- Need to prevent duplicate action sends

### Files to Modify
- `apps/web/src/components/views/SoloSessionContent.tsx` - Wire callbacks
- Possibly: `apps/web/src/hooks/use-rpg-agent.ts` - Review interface

---

## 🔜 Item 6: Auto-Start Mechanism (PENDING)

### Plan
Frontend sends `[SYSTEM:START]` message to trigger game opening without user input.

### Key Tasks
1. **Detect session initialization**: After GameState loads
   - Check if new session (no characters) vs. continued (has characters)
   - Check WebSocket connection status

2. **Send start message**:
   - New session: `[SYSTEM:START] new_session=true worldPackId={id}`
   - Continued session: `[SYSTEM:START] continued_session=true sessionId={id}`

3. **Prevent duplicates**: Use `useRef` to track if already sent

4. **Show loading state**: While agent processes start message
   - Display Welcome or Loading stage
   - Show loading animation

5. **Agent processes response**:
   - Agent must emit `set_stage` in response (enforced by prompts in Phase 3)
   - Frontend receives STAGE_CHANGED event
   - Stage renders opening scene

### Implementation Location
- SoloSessionContent component (useEffect hook)
- Or separate custom hook: `useAutoStart(sessionId, worldPackId)`

### Challenges
- Timing: Need to ensure GameState is loaded before sending
- Sequencing: Need to prevent sending before all providers initialized
- Agent readiness: Agent must be running before message sent

### Files to Modify
- `apps/web/src/components/views/SoloSessionContent.tsx` - Add auto-start logic
- Possibly: Create `apps/web/src/hooks/use-auto-start.ts` - Separate concern

---

## Architecture Overview (After Phase 2)

```
┌─────────────────────────────────────────────────────────┐
│ Game Session Page                                       │
│ /world/[worldId]/session/[sessionId]                   │
│                                                         │
│ ┌─────────────────────────────────────────────────────┐ │
│ │ GameSessionLayout (with GameViewport retro preset)  │ │
│ │                                                     │ │
│ │ ┌──────────────────────────────────────────────┐   │ │
│ │ │ CopilotProvider + EventBusProvider + ...     │   │ │
│ │ │                                              │   │ │
│ │ │ ┌────────────────────────────────────────┐   │   │ │
│ │ │ │ SoloSessionContent                     │   │   │ │
│ │ │ │ - Resolves characterId                 │   │   │ │
│ │ │ │ - Builds AI party                      │   │   │ │
│ │ │ │ - Wires action callbacks (Item 5)      │   │   │ │
│ │ │ │ - Auto-starts on load (Item 6)         │   │   │ │
│ │ │ │                                        │   │   │ │
│ │ │ │ ┌──────────────────────────────────┐   │   │   │ │
│ │ │ │ │ SoloView (Stage-Centric UI)     │   │   │   │ │
│ │ │ │ │                                  │   │   │   │ │
│ │ │ │ │ ┌──┬──────────────┬─────────┐   │   │   │   │ │
│ │ │ │ │ │SR│ MainStage    │ OOC Chat│   │   │   │   │ │
│ │ │ │ │ │  │ (narrative,  │ Drawer  │   │   │   │   │ │
│ │ │ │ │ │  │  dialogue,   │(drawer) │   │   │   │   │ │
│ │ │ │ │ │  │  combat...)  │         │   │   │   │   │ │
│ │ │ │ │ ├──┼──────────────┼─────────┤   │   │   │   │ │
│ │ │ │ │ │  │ CommandBar   │         │   │   │   │   │ │
│ │ │ │ │ └──┴──────────────┴─────────┘   │   │   │   │ │
│ │ │ │ └──────────────────────────────────┘   │   │   │ │
│ │ │ └────────────────────────────────────────┘   │   │ │
│ │ └──────────────────────────────────────────────┘   │ │
│ └─────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘

Key Components:
- SR (Status Rail): Character, party, situation panels
- MainStage: Dynamic content routing via StageContext
- OOC Drawer: ChatInterface for out-of-character chat
- CommandBar: Player action input
```

---

## Data Flow (Current & Pending)

### Event Flow (Phase 1 - Complete)
```
Agent Tool
  → emits event to eventBus
  → WebSocket broadcasts event
  → EventBusContext subscribers receive
  → useGameStateSync dispatches to GameStateContext
  → UI re-renders with updated state
```

### Action Flow (Phase 2 Item 5 - Pending)
```
Player clicks button in CommandBar (SoloView)
  → onAction callback (SoloSessionContent)
  → agent.addMessage(`[PLAYER:ACTION] ...`)
  → runAgentWithContext()
  → Agent processes action
  → Agent emits events/stages
  → WebSocket syncs to frontend
  → Stage updates, game progresses
```

### Auto-Start Flow (Phase 2 Item 6 - Pending)
```
Session Page loads
  → GameState initialized via GameStateProvider
  → WebSocket connected via EventBusProvider
  → SoloSessionContent mounts
  → useAutoStart detects new/continued session
  → Sends [SYSTEM:START] message to agent
  → Agent processes start message
  → Agent emits set_stage for opening scene
  → Stage renders narrative opening
  → Player can interact via CommandBar
```

---

## Testing Notes (So Far)

### Verified
- ✅ SoloSessionContent component compiles
- ✅ Solo route still works with extracted component
- ✅ Session route renders SoloView layout
- ✅ No TypeScript errors in modified files

### To Test (Phase 2 Items 5-6)
- [ ] CommandBar input sends to agent
- [ ] Quick actions trigger appropriate responses
- [ ] Auto-start message sent on session load
- [ ] Agent responds with set_stage
- [ ] Stages render correctly
- [ ] No stale data in stages

---

## Timeline

**Phase 2 Completed**: Items 3-4
- ✅ Shared component extraction
- ✅ Route transformation
- Commits: 49e0fb1, d67a833

**Phase 2 Remaining**: Items 5-6 (~2-3 days)
- 🔜 CommandBar → Agent wiring
- 🔜 Auto-start mechanism

**Then Phase 3**: Agent alignment (Items 7-9) (~2-3 days)
- Output post-processor
- Prompt revision
- Dead code cleanup

**Then Phase 4**: Interactive callbacks (Item 10) (~2-3 days)
- Dialogue response wiring
- Shop interaction wiring
- Rest scene wiring
- Combat action wiring

---

## Notes for Next Session

When resuming work on Items 5-6:

1. **CommandBar Interface**: Check `apps/web/src/components/stage/CommandBar.tsx` for exact callback signatures
2. **useRpgAgent Hook**: Review `apps/web/src/hooks/use-rpg-agent.ts` to understand:
   - How to add messages to agent
   - How to trigger processing
   - What context is available
3. **WorldPackId**: Determine how to get worldPackId in SoloSessionContent (may need to pass from route)
4. **Auto-start Timing**: Consider using `useEffect` with proper dependency tracking to avoid duplicate starts

Key files to review:
- `apps/web/src/components/stage/CommandBar.tsx` - Understand callback signatures
- `apps/web/src/hooks/use-rpg-agent.ts` - Understand agent interface
- `apps/web/src/contexts/GameStateContext.tsx` - Review GameState shape

---

## Commits Summary

| Commit | Item | Description |
|--------|------|-------------|
| 49e0fb1 | 3 | Extract SoloSessionContent into shared component |
| d67a833 | 4 | Session route renders SoloView instead of GMView |

### Total Phase 2 Progress
- **2 of 4 items complete** (50%)
- **Estimated completion**: 2-3 more days for items 5-6
