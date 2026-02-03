# Handoff: Phase 2 Agent Wiring Complete

**Date**: 2026-02-02
**Handoff Number**: 016

---

## Overview/Summary

Completed the Phase 2 AI Control Modes feature by wiring the LangGraph agent to the frontend tools. The agent can now detect participants in "assist" mode and generate contextual suggestions via CopilotKit frontend actions.

This completes the feedback loop:
1. User sets control mode to "assist" →
2. Agent detects via CopilotKit context →
3. Agent generates suggestions →
4. Agent calls `showSuggestions` frontend tool →
5. User sees suggestions in AISuggestionsPanel →
6. User accepts/modifies →
7. Action sent back to agent as chat message

## Background/Context

Phase 2 frontend was completed in handoff 015, which created:
- ControlModeSelector component
- AISuggestionsPanel component
- useAISuggestions hook with CopilotKit actions
- GameStateContext with participants/control modes

This session completed the agent-side wiring to make the feature functional end-to-end.

## Current State

What has been completed:
- [x] `useParticipantContext` hook - exposes control modes to agent
- [x] `assist-mode.md` prompt - instructs agent on assist mode behavior
- [x] Agent system prompt includes assist mode instructions
- [x] GMView wired to send accepted suggestions to agent
- [x] PlayerView wired to send accepted suggestions to agent
- [x] ViewRouter passes worldId through to views
- [x] Build passes successfully
- [x] Type check passes

What remains for full implementation:
- [ ] Test end-to-end with running agent
- [ ] Tune suggestion trigger timing
- [ ] Add Auto mode full implementation

## Technical Approach

### Participant Context Flow

```
┌─────────────────────────────────────────────────────────────┐
│  GameStateContext (React)                                   │
│  participants: [{participantId: "gm", controlMode: "assist"}]│
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼ (via useParticipantContext hook)
┌─────────────────────────────────────────────────────────────┐
│  CopilotKit Readable Context                                │
│  "Participants in assist mode who need AI suggestions"      │
│  → JSON array of participant objects                        │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼ (via AG-UI protocol)
┌─────────────────────────────────────────────────────────────┐
│  LangGraph Agent (system prompt includes assist-mode.md)    │
│  When assist mode detected:                                 │
│    1. Call startGeneratingSuggestions(participantId)        │
│    2. Generate 2-3 contextual suggestions                   │
│    3. Call showSuggestions(participantId, suggestions)      │
└─────────────────────────────────────────────────────────────┘
```

### Feedback Loop

```
┌─────────────────────────────────────────────────────────────┐
│  User clicks "Accept" on suggestion                         │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  handleAcceptSuggestion(suggestionId, actionText?)          │
│  → agent.addMessage({ role: "user",                         │
│       content: "[GM Action] {suggestion.action}" })         │
│  → runAgentWithContext()                                    │
│  → clearSuggestions()                                       │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  Agent processes action like normal user input              │
└─────────────────────────────────────────────────────────────┘
```

### Suggestion Format

The agent generates suggestions with this structure:
```typescript
interface AISuggestion {
  id: string;        // UUID
  action: string;    // "Use shield bash to knock goblin prone"
  reasoning: string; // "Perfect moment while off-balance"
  confidence: number; // 0-100
  category?: "action" | "dialogue" | "exploration" | "combat";
}
```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/hooks/use-participant-context.ts` | **NEW** Exposes control modes to agent via CopilotKit |
| `apps/web/src/hooks/index.ts` | Exports new hooks |
| `apps/web/src/components/views/GMView.tsx` | Wired up suggestion acceptance |
| `apps/web/src/components/views/PlayerView.tsx` | Wired up suggestion acceptance |
| `apps/web/src/components/views/ViewRouter.tsx` | Added worldId prop |
| `packages/prompts/src/raw/deep-agent/assist-mode.md` | **NEW** Agent instructions for assist mode |
| `packages/prompts/src/langfuse-executor.ts` | Added file map entry |
| `packages/prompts/src/generated/prompt-names.ts` | Added AssistMode enum |
| `packages/agents/src/rpg-deep-agent.ts` | Loads assist-mode prompt |

## Acceptance Criteria

Phase 2 Complete:
- [x] Participant context exposed to agent via CopilotKit readable
- [x] Agent system prompt includes assist mode instructions
- [x] Views wired to handle suggestion acceptance
- [x] Accepted suggestions sent as chat messages to agent
- [x] Build passes (`pnpm build`)
- [x] Type check passes (`pnpm typecheck:fast`)

## Open Questions/Considerations

1. **Suggestion Trigger Timing**: The prompt instructs the agent to generate suggestions "when appropriate" but doesn't specify exact triggers. May need tuning based on testing.

2. **Confidence Calibration**: Suggestion confidence levels (0-100) are at agent's discretion. May need examples or guidelines if they're too uniform.

3. **Multi-Participant Assist**: If both GM and player are in assist mode, agent should generate separate suggestions for each. The current implementation supports this.

4. **Auto Mode**: Still needs implementation - when a participant is in "auto" mode, the agent should control them fully. This is documented in the assist-mode prompt but not yet implemented.

## Next Steps

### Immediate (Test & Polish)
1. Run manual test with agent to verify suggestions appear
2. Tune suggestion generation timing
3. Add more category-specific suggestion examples if needed

### Phase 3: Solo Mode
1. Create `/solo/[sessionId]` route
2. Create SoloView component
3. AI GM and AI party members
4. Different layout (no GM/Player toggle needed)

### Phase 4: Site Pages
1. Play Hub (`/`)
2. User Dashboard (`/dashboard`)
3. World Library (`/worlds`)

---

## Files Changed

```
M  apps/web/src/app/(frontend)/world/[worldId]/session/[sessionId]/page.tsx
M  apps/web/src/components/views/GMView.tsx
M  apps/web/src/components/views/PlayerView.tsx
M  apps/web/src/components/views/ViewRouter.tsx
M  apps/web/src/hooks/index.ts
A  apps/web/src/hooks/use-participant-context.ts
M  packages/agents/src/rpg-deep-agent.ts
M  packages/prompts/src/langfuse-executor.ts
A  packages/prompts/src/raw/deep-agent/assist-mode.md
```

Note: `packages/prompts/src/generated/prompt-names.ts` was also modified but gets regenerated during build.
