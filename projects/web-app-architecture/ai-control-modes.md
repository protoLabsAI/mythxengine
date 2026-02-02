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
  participantId: string;
  currentMode: "manual" | "assist" | "auto";
  onChange: (mode: "manual" | "assist" | "auto") => void;
  canChangeMode: boolean;  // Only GM can change others' modes
}

function ControlModeSelector({
  participantId,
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
                onClick={() => onModify(suggestion.id, "")}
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

## Files to Create

| File | Purpose |
|------|---------|
| `apps/web/src/components/game/ControlModeSelector.tsx` | Manual/Assist/Auto toggle |
| `apps/web/src/components/game/AISuggestionsPanel.tsx` | AI suggestions in assist mode |

## State Changes

| Location | Change |
|----------|--------|
| Session state | Add `participants: ParticipantSettings[]` |
| GameSessionContext | Add participant management hooks |
| Views | Add control mode selector and suggestions panel |
