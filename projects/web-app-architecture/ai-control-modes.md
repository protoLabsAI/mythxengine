# AI Control Modes

Human-AI collaboration system for multiplayer game sessions.

## Overview

Every participant (GM and each player) can be set to one of three control modes, enabling hybrid sessions with any combination of human and AI participants.

---

## Control Mode Options

| Mode | Who Decides | AI Role | Use Case |
|------|-------------|---------|----------|
| **Manual** | Human only | None | Traditional TTRPG |
| **Assist** | Human decides | AI suggests options | New players, learning |
| **Auto** | AI decides | Full control | AI players, demo mode |

---

## Implementation

### Participant Settings Type

```typescript
interface ParticipantSettings {
  participantId: string;
  role: "gm" | "player";
  controlMode: "manual" | "assist" | "auto";
  aiPersona?: string;  // For auto mode: personality/style
}
```

### Session State Extension

```typescript
interface SessionState {
  // ... existing fields
  participants: ParticipantSettings[];
}
```

---

## UI Behavior by Mode

### Manual Mode

- Standard UI, no AI suggestions
- Human responds to all interrupts
- Full control over all decisions

### Assist Mode

- AI generates suggestions for actions
- Suggestions appear as selectable options
- Human can accept, modify, or ignore
- Useful for: "What should I do here?" situations

```typescript
interface AISuggestion {
  id: string;
  action: string;
  reasoning: string;
  confidence: number; // 0-1
}

interface AISuggestionsPanelProps {
  suggestions: AISuggestion[];
  onAccept: (id: string) => void;
  onModify: (id: string, modified: string) => void;
  onIgnore: () => void;
}
```

### Auto Mode

- AI controls the character/GM fully
- UI shows what AI is doing (read-only)
- Human can intervene by switching to manual
- Useful for: AI party members, demo mode

```typescript
interface AutoModeDisplayProps {
  participant: ParticipantSettings;
  currentAction: string;
  onTakeControl: () => void;  // Switch to manual
}
```

---

## Hybrid Session Examples

| GM | Players | Result |
|----|---------|--------|
| Manual | Manual | Classic TTRPG |
| Manual | Mixed (some Auto) | Human GM + AI party members |
| Assist | Manual | AI helps GM with rulings |
| Auto | Manual | Solo mode (AI GM) |
| Auto | Auto | Simulation/demo mode |
| Manual | Assist | GM + assisted new players |

---

## Control Mode Selector Component

**File:** `apps/web/src/components/game/ControlModeSelector.tsx`

```typescript
interface ControlModeSelectorProps {
  currentMode: "manual" | "assist" | "auto";
  onChange: (mode: "manual" | "assist" | "auto") => void;
  canChangeMode: boolean;  // Only GM can change others' modes
}

function ControlModeSelector({
  currentMode,
  onChange,
  canChangeMode,
}: ControlModeSelectorProps) {
  const modes = [
    { value: "manual", label: "Manual", icon: <UserIcon /> },
    { value: "assist", label: "Assist", icon: <SparklesIcon /> },
    { value: "auto", label: "Auto", icon: <BotIcon /> },
  ];

  return (
    <div className="flex gap-1">
      {modes.map(mode => (
        <PixelButton
          key={mode.value}
          variant={currentMode === mode.value ? "pixel" : "ghost"}
          onClick={() => onChange(mode.value)}
          disabled={!canChangeMode}
        >
          {mode.icon}
          <span className="ml-1">{mode.label}</span>
        </PixelButton>
      ))}
    </div>
  );
}
```

---

## AI Suggestions Panel

**File:** `apps/web/src/components/game/AISuggestionsPanel.tsx`

```typescript
function AISuggestionsPanel({ suggestions, onAccept, onModify, onIgnore }) {
  if (!suggestions.length) return null;

  return (
    <div className="p-4 border rounded bg-[var(--color-primary-500)]/10">
      <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
        <SparklesIcon className="w-4 h-4" />
        AI Suggestions
      </h3>

      <div className="space-y-2">
        {suggestions.map(suggestion => (
          <div key={suggestion.id} className="p-2 border rounded">
            <p className="text-sm">{suggestion.action}</p>
            <p className="text-xs text-gray-500 mt-1">{suggestion.reasoning}</p>
            <div className="flex gap-2 mt-2">
              <PixelButton
                variant="pixel"
                className="text-xs"
                onClick={() => onAccept(suggestion.id)}
              >
                Accept
              </PixelButton>
              <PixelButton
                variant="ghost"
                className="text-xs"
                onClick={() => onModify(suggestion.id, suggestion.action)}
              >
                Modify
              </PixelButton>
            </div>
          </div>
        ))}
      </div>

      <PixelButton
        variant="ghost"
        className="w-full mt-2 text-xs"
        onClick={onIgnore}
      >
        Ignore suggestions
      </PixelButton>
    </div>
  );
}
```

---

## Integration with Views

### GMView with Control Mode

```typescript
function GMView({ sessionId, chatComponent }) {
  const { participants, updateParticipant } = useGameSession();
  const gmSettings = participants.find(p => p.role === "gm");

  return (
    <div className="flex h-full">
      {/* ... left sidebar ... */}

      <main className="flex-1">
        {gmSettings?.controlMode === "assist" && (
          <AISuggestionsPanel suggestions={suggestions} /* ... */ />
        )}
        {chatComponent}
      </main>

      <aside className="w-80 border-l">
        {gmSettings && (
          <div className="p-2 border-b">
            <ControlModeSelector
              participantId={gmSettings.participantId}
              currentMode={gmSettings.controlMode ?? "manual"}
              onChange={(mode) => updateParticipant(gmSettings.participantId, { controlMode: mode })}
              canChangeMode={true}
            />
          </div>
        )}
        <OutcomePanel mode="gm" />
        <GMToolsPanel />
      </aside>

      <InterruptOverlay />
    </div>
  );
}
```

### PlayerView with Control Mode

```typescript
function PlayerView({ sessionId, chatComponent, playerId }) {
  const { participants, updateParticipant } = useGameSession();
  const mySettings = participants.find(p => p.participantId === playerId);
  const isGM = useIsGM();

  return (
    <div className="flex h-full">
      {/* ... left sidebar ... */}

      <main className="flex-1">
        {mySettings?.controlMode === "assist" && (
          <AISuggestionsPanel suggestions={suggestions} /* ... */ />
        )}
        {chatComponent}
      </main>

      <aside className="w-80 border-l">
        <div className="p-2 border-b">
          <ControlModeSelector
            participantId={playerId}
            currentMode={mySettings?.controlMode ?? "manual"}
            onChange={(mode) => updateParticipant(playerId, { controlMode: mode })}
            canChangeMode={isGM || mySettings?.participantId === playerId}
          />
        </div>
        <OutcomePanel mode="player" playerId={playerId} />
      </aside>

      <InterruptOverlay />
    </div>
  );
}
```

---

## AI Persona Configuration

When in Auto mode, the AI uses a persona to guide its decisions:

```typescript
interface AIPersona {
  name: string;
  description: string;
  traits: string[];
  playStyle: "cautious" | "balanced" | "aggressive" | "chaotic";
}

const DEFAULT_PERSONAS: AIPersona[] = [
  {
    name: "Cautious Explorer",
    description: "Careful, methodical, values safety",
    traits: ["thinks before acting", "checks for traps", "supports the party"],
    playStyle: "cautious",
  },
  {
    name: "Bold Hero",
    description: "Brave, decisive, leads from the front",
    traits: ["takes initiative", "protects allies", "faces danger head-on"],
    playStyle: "aggressive",
  },
  {
    name: "Cunning Trickster",
    description: "Creative, unpredictable, finds clever solutions",
    traits: ["thinks outside the box", "uses environment", "surprises enemies"],
    playStyle: "chaotic",
  },
];
```

---

## CopilotKit Frontend Tools Integration

Instead of polling for suggestions, we use CopilotKit's `useCopilotAction` to let the agent **push suggestions to the frontend**. This creates a reactive pattern where the agent proactively offers help in Assist mode.

### Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  LangGraph Agent (rpgAgent)                                  │
│                                                              │
│  When participant.controlMode === "assist":                  │
│    - Observes game context                                   │
│    - Generates contextual suggestions                        │
│    - Calls frontend tool: showSuggestions(suggestions)       │
│                                                              │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼ (via CopilotKit AG-UI protocol)
┌─────────────────────────────────────────────────────────────┐
│  Frontend (React)                                            │
│                                                              │
│  useCopilotAction({                                          │
│    name: "showSuggestions",                                  │
│    handler: ({ suggestions }) => setSuggestions(suggestions) │
│  })                                                          │
│                                                              │
│  User accepts → agent receives feedback → continues          │
└─────────────────────────────────────────────────────────────┘
```

### Frontend Actions to Define

**File:** `apps/web/src/hooks/use-ai-suggestions.ts`

```typescript
import { useCopilotAction } from "@copilotkit/react-core";
import { useState, useCallback } from "react";
import type { AISuggestion } from "@/components/game";

/**
 * Hook to receive AI suggestions from the agent via CopilotKit.
 * The agent calls "showSuggestions" to push suggestions to the UI.
 */
export function useAISuggestions(participantId: string) {
  const [suggestions, setSuggestions] = useState<AISuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Agent calls this to push suggestions to the frontend
  useCopilotAction({
    name: "showSuggestions",
    description: "Display AI suggestions to help the player/GM decide their next action",
    parameters: [
      {
        name: "participantId",
        type: "string",
        description: "The participant these suggestions are for",
        required: true,
      },
      {
        name: "suggestions",
        type: "object[]",
        description: "Array of suggested actions",
        attributes: [
          { name: "id", type: "string", required: true },
          { name: "action", type: "string", required: true },
          { name: "reasoning", type: "string", required: true },
          { name: "confidence", type: "number", required: true },
          { name: "category", type: "string", required: false },
        ],
      },
    ],
    handler: ({ participantId: targetId, suggestions: newSuggestions }) => {
      // Only show suggestions meant for this participant
      if (targetId === participantId) {
        setSuggestions(newSuggestions);
        setIsLoading(false);
      }
    },
  });

  // Agent calls this when starting to generate suggestions
  useCopilotAction({
    name: "startGeneratingSuggestions",
    description: "Indicate that AI is generating suggestions",
    parameters: [
      { name: "participantId", type: "string", required: true },
    ],
    handler: ({ participantId: targetId }) => {
      if (targetId === participantId) {
        setIsLoading(true);
      }
    },
  });

  // Clear suggestions (called when user accepts/ignores)
  const clearSuggestions = useCallback(() => {
    setSuggestions([]);
  }, []);

  return {
    suggestions,
    isLoading,
    clearSuggestions,
  };
}
```

### Agent-Side Integration

The LangGraph agent needs to call these frontend tools when in Assist mode:

```python
# In the agent graph, when a participant is in assist mode:

async def maybe_generate_suggestions(state, participant_id):
    """Generate suggestions if participant is in assist mode."""
    participant = get_participant(state, participant_id)

    if participant.control_mode != "assist":
        return

    # Signal that we're generating
    await call_frontend_tool("startGeneratingSuggestions", {
        "participantId": participant_id
    })

    # Generate contextual suggestions based on game state
    suggestions = await generate_suggestions(state, participant)

    # Push suggestions to frontend
    await call_frontend_tool("showSuggestions", {
        "participantId": participant_id,
        "suggestions": [
            {
                "id": str(uuid4()),
                "action": s.action,
                "reasoning": s.reasoning,
                "confidence": s.confidence,
                "category": s.category
            }
            for s in suggestions
        ]
    })
```

### Interactive Actions with renderAndWaitForResponse

For actions that need user confirmation, use `renderAndWaitForResponse`:

```typescript
useCopilotAction({
  name: "confirmAction",
  description: "Get user confirmation before executing an action",
  parameters: [
    { name: "action", type: "string", required: true },
    { name: "consequences", type: "string", required: true },
  ],
  renderAndWaitForResponse: ({ args, respond }) => (
    <ActionConfirmationDialog
      action={args.action}
      consequences={args.consequences}
      onConfirm={() => respond("confirmed")}
      onCancel={() => respond("canceled")}
    />
  ),
});
```

---

## Files Created (Phase 2)

| File | Purpose | Status |
|------|---------|--------|
| `apps/web/src/components/game/ControlModeSelector.tsx` | Manual/Assist/Auto toggle | ✅ Done |
| `apps/web/src/components/game/AISuggestionsPanel.tsx` | AI suggestions display | ✅ Done |
| `apps/web/src/contexts/GameStateContext.tsx` | Added participants + control modes | ✅ Done |
| `apps/web/src/hooks/use-ai-suggestions.ts` | CopilotKit frontend tools for suggestions | ✅ Done |
| `apps/web/src/hooks/use-participant-context.ts` | Exposes control modes to agent | ✅ Done |
| `packages/prompts/src/raw/deep-agent/assist-mode.md` | Agent instructions for assist mode | ✅ Done |
| `stories/Game/ControlModeSelector.stories.tsx` | Storybook stories | ✅ Done |
| `stories/Game/AISuggestionsPanel.stories.tsx` | Storybook stories | ✅ Done |

## State Changes

| Location | Change | Status |
|----------|--------|--------|
| GameStateContext | Add `participants: ParticipantSettings[]` | ✅ Done |
| GameStateContext | Add participant management hooks | ✅ Done |
| Views | Add control mode selector | ✅ Done |
| Views | Add suggestions panel | ✅ Done |
| Views | Wire accepted suggestions to agent | ✅ Done |
| Agent | Include assist-mode prompt | ✅ Done |

## How the Feedback Loop Works

1. **User sets assist mode**: ControlModeSelector → GameStateContext → useParticipantContext → CopilotKit readable
2. **Agent detects**: System prompt includes assist-mode.md instructions, agent sees context
3. **Agent generates**: Calls `startGeneratingSuggestions`, then `showSuggestions` with suggestions
4. **UI displays**: useAISuggestions hook receives via useCopilotAction, AISuggestionsPanel renders
5. **User accepts**: `handleAcceptSuggestion` sends action as chat message prefixed with `[GM Action]` or `[Character Name Action]`
6. **Agent processes**: Treats accepted action like normal user input
