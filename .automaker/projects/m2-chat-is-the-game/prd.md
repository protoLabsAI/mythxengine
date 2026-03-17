# PRD: M2: Chat IS the Game

## Situation

MythxEngine has completed M1.5 (transport stabilization). CopilotKit is now an invisible transport layer — all game output flows through WebSocket EventBus into a stage-driven viewport. The app works but the UX is architecturally awkward: game events render in a custom viewport outside the natural chat flow, player choices appear in a modal interrupt overlay, and the conversation thread feels secondary.

## Problem

The current architecture treats chat as plumbing and the stage viewport as the real UI. This creates three pain points: (1) Game events (combat, skill rolls, shop) render in a bespoke component hierarchy disconnected from context. (2) Player choices use a modal interrupt that blocks the entire screen and doesn't feel native. (3) Building multiplayer on this foundation requires rebuilding the rendering layer anyway — CopilotKit native patterns make multiplayer feel natural for free.

## Approach

Replace the stage-driven viewport with CopilotKit-native rendering: useCopilotAction with render prop for all game event cards, renderAndWaitForResponse for player choices (replaces interrupt modal), useCoAgentStateRender for persistent status indicators. Clean up event flow audit items 4-12 as prerequisite stabilization. Remove dead viewport code after migration.

## Results

Game events render inline in chat as rich interactive cards. Player choices are first-class chat interactions, not modal interruptions. Persistent game state visible in sidebar/overlay via agent state. Architecture ready for multiplayer (M3). Event flow audit fully resolved.

## Constraints

PRs must stay under 200 lines of changes,All packages must build and typecheck after each phase,CopilotKit version pinned — use local interfaces not imported types,No restart of the dev server during development,Existing game card components reused — not rewritten from scratch,Each phase independently testable with build + typecheck passing
