# Handoff: AI Control Modes (Phase 2)

**Date**: 2026-02-02
**Handoff Number**: 015

---

## Overview/Summary

Implemented Phase 2 of the web app architecture: AI Control Modes with CopilotKit frontend tools integration. This enables human-AI collaboration where participants can be set to Manual, Assist, or Auto modes.

Key achievement: Instead of polling for suggestions, the architecture now uses CopilotKit's `useCopilotAction` to let the agent **push suggestions to the frontend** - a cleaner reactive pattern.

## Background/Context

Phase 1 completed the ViewRouter integration with 3-column layout, OutcomePanel, and GMToolsPanel. Phase 2 adds the ability for AI to assist human players/GMs through contextual suggestions.

**Control Mode Options:**
| Mode | Who Decides | AI Role |
|------|-------------|---------|
| Manual | Human only | None |
| Assist | Human decides | AI suggests options |
| Auto | AI decides | Full control |

**Key Design Decision:** Use CopilotKit frontend tools (`useCopilotAction`) so the agent can push suggestions to the UI, rather than having the frontend poll for suggestions.

## Current State

What has been completed:
- [x] ControlModeSelector component (Manual/Assist/Auto toggle)
- [x] ControlModeBadge component (inline mode indicator)
- [x] AISuggestionsPanel component (displays suggestions with accept/modify/ignore)
- [x] GameStateContext extended with participants and control modes
- [x] useAISuggestions hook with CopilotKit frontend tools
- [x] GMView integration (control mode in right sidebar header)
- [x] PlayerView integration (control mode in right sidebar header)
- [x] Storybook stories for both components
- [x] Architecture documentation updated
- [x] Build passes successfully

What remains:
- [ ] Wire agent to call `showSuggestions` when participant is in assist mode
- [ ] Implement feedback loop (user accepts → send to agent)
- [ ] Add AI persona selection for Auto mode

## Technical Approach

### CopilotKit Frontend Tools Pattern

```
┌─────────────────────────────────────────────────────────────┐
│  LangGraph Agent (rpgAgent)                                  │
│  When participant.controlMode === "assist":                  │
│    → Calls frontend tool: showSuggestions(suggestions)       │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼ (via CopilotKit AG-UI protocol)
┌─────────────────────────────────────────────────────────────┐
│  Frontend (React)                                            │
│  useCopilotAction("showSuggestions") → setSuggestions()     │
│  AISuggestionsPanel displays them                            │
└─────────────────────────────────────────────────────────────┘
```

### useAISuggestions Hook

Registers three CopilotKit actions:
1. `showSuggestions` - Agent pushes suggestions to display
2. `startGeneratingSuggestions` - Show loading state
3. `clearSuggestions` - Agent clears suggestions

### State Structure

```typescript
interface ParticipantSettings {
  participantId: string;
  role: "gm" | "player";
  controlMode: "manual" | "assist" | "auto";
  characterId?: string;
  aiPersona?: AIPersona;
}

// In GameStateContext
participants: ParticipantSettings[]
```

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/components/game/ControlModeSelector.tsx` | Manual/Assist/Auto toggle |
| `apps/web/src/components/game/AISuggestionsPanel.tsx` | Displays agent suggestions |
| `apps/web/src/hooks/use-ai-suggestions.ts` | CopilotKit frontend tools hook |
| `apps/web/src/contexts/GameStateContext.tsx` | Participants + control modes |
| `apps/web/src/components/views/GMView.tsx` | GM view with control mode |
| `apps/web/src/components/views/PlayerView.tsx` | Player view with control mode |
| `stories/Game/ControlModeSelector.stories.tsx` | Storybook stories |
| `stories/Game/AISuggestionsPanel.stories.tsx` | Storybook stories |
| `projects/web-app-architecture/ai-control-modes.md` | Architecture doc |
| `projects/web-app-architecture/README.md` | Overall status |

## Acceptance Criteria

Phase 2 Frontend Complete:
- [x] Control mode selector appears in GM/Player view sidebars
- [x] Switching modes updates GameStateContext
- [x] useAISuggestions hook registered with CopilotKit
- [x] AISuggestionsPanel shows loading and suggestion states
- [x] Build passes (`pnpm build`)
- [x] Storybook stories demonstrate all variants

## Open Questions/Considerations

1. **Agent integration priority**: Should we complete Phase 2 by wiring the agent, or move to Phase 3 (Solo Mode)?

2. **Feedback mechanism**: When user accepts a suggestion, how should it be sent back to the agent? Options:
   - Inject as a user message
   - Call a separate "acceptSuggestion" action
   - Use CopilotKit's built-in response mechanism

3. **Suggestion triggers**: When should the agent generate suggestions?
   - After every GM message?
   - When player hasn't responded in X seconds?
   - Only when explicitly requested?

4. **Auto mode**: How should the UI behave when a participant is in Auto mode?
   - Read-only view of AI actions?
   - Ability to interrupt and take control?

## Next Steps

### Immediate (Complete Phase 2)
1. Add agent logic to detect assist mode participants
2. Implement suggestion generation in agent graph
3. Call `showSuggestions` frontend tool
4. Handle user feedback (accept/modify)

### Phase 3: Solo Mode
1. Create `/solo/[sessionId]` route
2. Create SoloView component
3. AI GM and AI party members
4. Different layout (no GM/Player toggle)

---

## Files Changed (Uncommitted)

```
M  apps/web/src/components/game/index.ts
M  apps/web/src/components/views/GMView.tsx
M  apps/web/src/components/views/PlayerView.tsx
M  apps/web/src/contexts/GameStateContext.tsx
M  projects/web-app-architecture/README.md
M  projects/web-app-architecture/ai-control-modes.md
A  apps/web/src/components/game/AISuggestionsPanel.tsx
A  apps/web/src/components/game/ControlModeSelector.tsx
A  apps/web/src/hooks/use-ai-suggestions.ts
A  stories/Game/AISuggestionsPanel.stories.tsx
A  stories/Game/ControlModeSelector.stories.tsx
```
