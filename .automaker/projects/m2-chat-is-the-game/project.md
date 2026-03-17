# M2: Chat IS the Game

Replace stage-driven viewport with CopilotKit-native rendering. Game events render inline in chat as rich cards, player choices are first-class chat interactions, persistent game state visible via agent state. Architecture ready for multiplayer (M3).

**Status:** active
**Created:** 2026-02-24T05:18:18.093Z
**Updated:** 2026-03-16T17:21:47.876Z

## PRD

### Situation

MythxEngine has completed M1.5 (transport stabilization). CopilotKit is now an invisible transport layer — all game output flows through WebSocket EventBus into a stage-driven viewport. The app works but the UX is architecturally awkward: game events render in a custom viewport outside the natural chat flow, player choices appear in a modal interrupt overlay, and the conversation thread feels secondary.

### Problem

The current architecture treats chat as plumbing and the stage viewport as the real UI. This creates three pain points: (1) Game events (combat, skill rolls, shop) render in a bespoke component hierarchy disconnected from context. (2) Player choices use a modal interrupt that blocks the entire screen and doesn't feel native. (3) Building multiplayer on this foundation requires rebuilding the rendering layer anyway — CopilotKit native patterns make multiplayer feel natural for free.

### Approach

Replace the stage-driven viewport with CopilotKit-native rendering: useCopilotAction with render prop for all game event cards, renderAndWaitForResponse for player choices (replaces interrupt modal), useCoAgentStateRender for persistent status indicators. Clean up event flow audit items 4-12 as prerequisite stabilization. Remove dead viewport code after migration.

### Results

Game events render inline in chat as rich interactive cards. Player choices are first-class chat interactions, not modal interruptions. Persistent game state visible in sidebar/overlay via agent state. Architecture ready for multiplayer (M3). Event flow audit fully resolved.

### Constraints

PRs must stay under 200 lines of changes,All packages must build and typecheck after each phase,CopilotKit version pinned — use local interfaces not imported types,No restart of the dev server during development,Existing game card components reused — not rewritten from scratch,Each phase independently testable with build + typecheck passing

## Milestones

### 1. Event Flow Stabilization

Fix remaining audit items 4-12. Clean foundation before architectural migration.

**Status:** pending

#### Phases

1. **Fix clock payloads and character event safety** (small)
2. **Clean dead events and fix race conditions** (small)
3. **Fix type casts and remove debug artifacts** (small)

### 2. CopilotKit Action Registration

Wire existing game components into CopilotKit action system. Game events and player choices render inline in chat.

**Status:** pending

#### Phases

1. **Register display event actions** (medium)
2. **Register interactive choice actions** (medium)
3. **Register agent state renderer** (medium)

### 3. Agent-Side Migration

Update the LangGraph agent to use CopilotKit frontend actions instead of set_stage tool and custom interrupt system.

**Status:** pending

#### Phases

1. **Update agent to emit frontend actions** (medium)
2. **Update agent prompts for action-based rendering** (medium)

### 4. Provider Cleanup and Chat-First Layout

Remove old stage/interrupt systems and restructure UI to chat-centered layout.

**Status:** pending

#### Phases

1. **Remove interrupt system** (medium)
2. **Remove stage system** (medium)
3. **Chat-first layout restructure** (large)
