# Interrupt System

Player input forms for agent-initiated pauses. When the agent needs player input, it sends an interrupt request via WebSocket. The UI displays the appropriate form, collects input, and sends the response back.

## Interrupt Flow

```
┌─────────────┐     1. INTERRUPT_REQUEST     ┌─────────────┐
│    Agent    │─────────────────────────────▶│  WebSocket  │
└─────────────┘                              └──────┬──────┘
                                                    │
                                                    ▼
                                           ┌───────────────┐
                                           │ EventBusCtx   │
                                           │ pendingInterrupt
                                           └───────┬───────┘
                                                   │
                                                   ▼
                                           ┌───────────────┐
                                           │ DialogContext │
                                           │ showDialog()  │
                                           └───────┬───────┘
                                                   │
                                                   ▼
                                           ┌───────────────┐
                                           │InterruptRouter│
                                           └───────┬───────┘
                                                   │
                                                   ▼
                                           ┌───────────────┐
                                           │ Specific Form │
                                           │ (e.g. Combat) │
                                           └───────┬───────┘
                                                   │
                                                   │ 2. User input
                                                   ▼
                                           ┌───────────────┐
                                           │ onResolve()   │
                                           └───────┬───────┘
                                                   │
                                                   ▼
┌─────────────┐     3. INTERRUPT_RESPONSE    ┌─────────────┐
│    Agent    │◀─────────────────────────────│  WebSocket  │
└─────────────┘                              └─────────────┘
```

## Interrupt Types

From rogue-borg's `interruptConfig.tsx`:

| Type | Use Case | Form |
|------|----------|------|
| `PROPOSE_ACTION` | Player declares intent | PlayerActionForm |
| `CHOOSE_COMBAT_ACTION` | Attack/Defend/Flee | CombatActionForm |
| `ROLL_TEST` | Ability check with stakes | RollTestForm |
| `DECLARE_STAKES` | Set success/failure outcomes | StakesForm |
| `CONFIRMATION` | Yes/No decision | ConfirmationForm |
| `SELECTION` | Pick from options | SelectionForm |
| `GROUP_CONSENSUS` | Party vote | GroupVoteForm |
| `DEATH_CHOICE` | Spend omen or die | DeathChoiceForm |
| `LOOT_GAIN` | Choose items | LootForm |
| `ABILITY_CHANGES` | Level up choices | AbilityForm |

## PendingInterrupt Interface

```typescript
interface PendingInterrupt {
  id: string;                    // Unique ID for this interrupt
  type: InterruptType;           // Which form to show
  characterId?: string;          // Target character
  characterName?: string;        // For display
  message: string;               // Prompt text
  options?: unknown;             // Type-specific options
  context?: {                    // Additional context
    targetDR?: number;
    ability?: string;
    stakes?: { onSuccess: string; onFailure: string };
    choices?: Array<{ id: string; label: string; description?: string }>;
  };
  timeout?: number;              // Optional timeout in seconds
  createdAt: number;             // Timestamp
}
```

## InterruptFormWrapper Component

Container for all interrupt forms with consistent styling.

```typescript
interface InterruptFormWrapperProps {
  interruptType: string;
  characterName?: string;
  message: string;
  borderColor?: 'info' | 'warning' | 'danger';
  icon?: string;
  title?: string;
  children: ReactNode;
  onResolve: (response: unknown) => void;
  onDismiss?: () => void;
}

export function InterruptFormWrapper({
  interruptType,
  characterName,
  message,
  borderColor = 'info',
  icon,
  title,
  children,
  onResolve,
  onDismiss,
}: InterruptFormWrapperProps) {
  const borderColors = {
    info: 'border-info-500',
    warning: 'border-warning-500',
    danger: 'border-error-500',
  };

  return (
    <div className={cn(
      'p-4 rounded-lg border-2 bg-background-secondary',
      borderColors[borderColor]
    )}>
      {/* Header */}
      <div className="flex items-center gap-2 mb-3">
        {icon && <span className="text-xl">{icon}</span>}
        <div>
          {title && <h3 className="font-bold">{title}</h3>}
          {characterName && (
            <span className="text-sm text-foreground-muted">
              {characterName}
            </span>
          )}
        </div>
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="ml-auto text-foreground-muted hover:text-foreground"
          >
            ×
          </button>
        )}
      </div>

      {/* Message */}
      <p className="mb-4 text-foreground-secondary">{message}</p>

      {/* Form content */}
      {children}
    </div>
  );
}
```

## InterruptRouter Component

Routes interrupt types to specific forms.

```typescript
interface InterruptRouterProps {
  interrupt: PendingInterrupt;
  onResolve: (response: unknown) => void;
  onDismiss: () => void;
}

export function InterruptRouter({
  interrupt,
  onResolve,
  onDismiss,
}: InterruptRouterProps) {
  const { type, characterName, message, context } = interrupt;

  switch (type) {
    case 'PROPOSE_ACTION':
      return (
        <PlayerActionForm
          characterName={characterName}
          message={message}
          onResolve={onResolve}
          onDismiss={onDismiss}
        />
      );

    case 'CHOOSE_COMBAT_ACTION':
      return (
        <CombatActionForm
          characterName={characterName}
          message={message}
          onResolve={onResolve}
        />
      );

    case 'ROLL_TEST':
      return (
        <RollTestForm
          characterName={characterName}
          message={message}
          targetDR={context?.targetDR}
          ability={context?.ability}
          stakes={context?.stakes}
          onResolve={onResolve}
        />
      );

    case 'CONFIRMATION':
      return (
        <ConfirmationForm
          message={message}
          onResolve={onResolve}
        />
      );

    case 'SELECTION':
      return (
        <SelectionForm
          message={message}
          choices={context?.choices ?? []}
          onResolve={onResolve}
        />
      );

    default:
      return (
        <div className="p-4 bg-warning-500/20 rounded">
          Unknown interrupt type: {type}
          <button onClick={onDismiss}>Dismiss</button>
        </div>
      );
  }
}
```

## Core Form Implementations

### PlayerActionForm

```typescript
interface PlayerActionFormProps {
  characterName?: string;
  message: string;
  onResolve: (response: { action: string }) => void;
  onDismiss: () => void;
}

export function PlayerActionForm({
  characterName,
  message,
  onResolve,
  onDismiss,
}: PlayerActionFormProps) {
  const [action, setAction] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (action.trim()) {
      onResolve({ action: action.trim() });
    }
  };

  return (
    <InterruptFormWrapper
      interruptType="PROPOSE_ACTION"
      characterName={characterName}
      message={message}
      icon="💬"
      title="What do you do?"
      borderColor="info"
      onDismiss={onDismiss}
      onResolve={onResolve}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <textarea
          value={action}
          onChange={(e) => setAction(e.target.value)}
          placeholder="Describe your action..."
          className="w-full p-2 rounded bg-background border border-border"
          rows={3}
          autoFocus
        />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={!action.trim()}
            className="px-4 py-2 rounded bg-info-600 hover:bg-info-700 disabled:opacity-50"
          >
            Submit
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-2 rounded bg-background-tertiary hover:bg-background"
          >
            Cancel
          </button>
        </div>
      </form>
    </InterruptFormWrapper>
  );
}
```

### CombatActionForm

```typescript
interface CombatActionFormProps {
  characterName?: string;
  message: string;
  onResolve: (response: { action: 'attack' | 'defend' | 'flee' | 'other'; target?: string; details?: string }) => void;
}

export function CombatActionForm({
  characterName,
  message,
  onResolve,
}: CombatActionFormProps) {
  const [selectedAction, setSelectedAction] = useState<string | null>(null);
  const [details, setDetails] = useState('');

  const actions = [
    { id: 'attack', label: 'Attack', icon: '⚔️', color: 'error' },
    { id: 'defend', label: 'Defend', icon: '🛡️', color: 'info' },
    { id: 'flee', label: 'Flee', icon: '🏃', color: 'warning' },
    { id: 'other', label: 'Other', icon: '✨', color: 'default' },
  ];

  return (
    <InterruptFormWrapper
      interruptType="CHOOSE_COMBAT_ACTION"
      characterName={characterName}
      message={message}
      icon="⚔️"
      title="Combat Action"
      borderColor="danger"
      onResolve={onResolve}
    >
      <div className="grid grid-cols-2 gap-2 mb-3">
        {actions.map(({ id, label, icon }) => (
          <button
            key={id}
            onClick={() => setSelectedAction(id)}
            className={cn(
              'p-3 rounded border text-left transition-colors',
              selectedAction === id
                ? 'bg-accent-electric-yellow/20 border-accent-electric-yellow'
                : 'bg-background border-border hover:border-foreground-muted'
            )}
          >
            <span className="mr-2">{icon}</span>
            {label}
          </button>
        ))}
      </div>

      {selectedAction === 'other' && (
        <input
          type="text"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Describe your action..."
          className="w-full p-2 rounded bg-background border border-border mb-3"
        />
      )}

      <button
        onClick={() => onResolve({
          action: selectedAction as any,
          details: selectedAction === 'other' ? details : undefined,
        })}
        disabled={!selectedAction || (selectedAction === 'other' && !details)}
        className="w-full py-2 rounded bg-error-600 hover:bg-error-700 disabled:opacity-50"
      >
        Confirm
      </button>
    </InterruptFormWrapper>
  );
}
```

### RollTestForm

```typescript
interface RollTestFormProps {
  characterName?: string;
  message: string;
  targetDR?: number;
  ability?: string;
  stakes?: { onSuccess: string; onFailure: string };
  onResolve: (response: { roll: number; modifier: number; total: number }) => void;
}

export function RollTestForm({
  characterName,
  message,
  targetDR,
  ability,
  stakes,
  onResolve,
}: RollTestFormProps) {
  const [roll, setRoll] = useState<number | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const modifier = 0; // Would come from character sheet

  const handleRoll = () => {
    setIsRolling(true);
    // Animated roll
    const rollResult = Math.floor(Math.random() * 20) + 1;
    setTimeout(() => {
      setRoll(rollResult);
      setIsRolling(false);
    }, 500);
  };

  const handleConfirm = () => {
    if (roll !== null) {
      onResolve({ roll, modifier, total: roll + modifier });
    }
  };

  return (
    <InterruptFormWrapper
      interruptType="ROLL_TEST"
      characterName={characterName}
      message={message}
      icon="🎲"
      title={ability ? `${ability} Test` : 'Ability Test'}
      borderColor="warning"
      onResolve={onResolve}
    >
      {targetDR && (
        <div className="mb-3 p-2 rounded bg-background">
          <span className="text-foreground-muted">Target DR:</span>
          <span className="ml-2 font-bold text-lg">{targetDR}</span>
        </div>
      )}

      {stakes && (
        <div className="mb-3 space-y-1 text-sm">
          <div className="text-success-400">
            ✓ Success: {stakes.onSuccess}
          </div>
          <div className="text-error-400">
            ✗ Failure: {stakes.onFailure}
          </div>
        </div>
      )}

      {roll === null ? (
        <button
          onClick={handleRoll}
          disabled={isRolling}
          className={cn(
            'w-full py-3 rounded bg-warning-600 hover:bg-warning-700',
            isRolling && 'animate-pulse'
          )}
        >
          {isRolling ? '🎲 Rolling...' : '🎲 Roll d20'}
        </button>
      ) : (
        <div className="space-y-3">
          <DiceDisplay
            roll={roll}
            modifier={modifier}
            total={roll + modifier}
            targetDR={targetDR}
            success={targetDR ? roll + modifier >= targetDR : undefined}
            isCrit={roll === 20}
            isFumble={roll === 1}
            size="lg"
          />
          <button
            onClick={handleConfirm}
            className="w-full py-2 rounded bg-success-600 hover:bg-success-700"
          >
            Confirm Result
          </button>
        </div>
      )}
    </InterruptFormWrapper>
  );
}
```

### ConfirmationForm

```typescript
interface ConfirmationFormProps {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onResolve: (response: { confirmed: boolean }) => void;
}

export function ConfirmationForm({
  message,
  confirmLabel = 'Yes',
  cancelLabel = 'No',
  onResolve,
}: ConfirmationFormProps) {
  return (
    <InterruptFormWrapper
      interruptType="CONFIRMATION"
      message={message}
      icon="❓"
      title="Confirm"
      borderColor="info"
      onResolve={onResolve}
    >
      <div className="flex gap-2">
        <button
          onClick={() => onResolve({ confirmed: true })}
          className="flex-1 py-2 rounded bg-success-600 hover:bg-success-700"
        >
          {confirmLabel}
        </button>
        <button
          onClick={() => onResolve({ confirmed: false })}
          className="flex-1 py-2 rounded bg-background-tertiary hover:bg-background"
        >
          {cancelLabel}
        </button>
      </div>
    </InterruptFormWrapper>
  );
}
```

### SelectionForm

```typescript
interface SelectionFormProps {
  message: string;
  choices: Array<{ id: string; label: string; description?: string }>;
  allowMultiple?: boolean;
  onResolve: (response: { selected: string | string[] }) => void;
}

export function SelectionForm({
  message,
  choices,
  allowMultiple = false,
  onResolve,
}: SelectionFormProps) {
  const [selected, setSelected] = useState<string[]>([]);

  const toggleChoice = (id: string) => {
    if (allowMultiple) {
      setSelected((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    } else {
      setSelected([id]);
    }
  };

  return (
    <InterruptFormWrapper
      interruptType="SELECTION"
      message={message}
      icon="📋"
      title="Choose"
      borderColor="info"
      onResolve={onResolve}
    >
      <div className="space-y-2 mb-3">
        {choices.map((choice) => (
          <button
            key={choice.id}
            onClick={() => toggleChoice(choice.id)}
            className={cn(
              'w-full p-3 rounded border text-left',
              selected.includes(choice.id)
                ? 'bg-info-500/20 border-info-500'
                : 'bg-background border-border hover:border-foreground-muted'
            )}
          >
            <div className="font-medium">{choice.label}</div>
            {choice.description && (
              <div className="text-sm text-foreground-muted">
                {choice.description}
              </div>
            )}
          </button>
        ))}
      </div>

      <button
        onClick={() =>
          onResolve({ selected: allowMultiple ? selected : selected[0] })
        }
        disabled={selected.length === 0}
        className="w-full py-2 rounded bg-info-600 hover:bg-info-700 disabled:opacity-50"
      >
        Confirm Selection
      </button>
    </InterruptFormWrapper>
  );
}
```

## Integration with DialogContext

```typescript
// In game session page
function GameSession() {
  const { pendingInterrupt, sendInterruptResponse } = useEventBus();
  const { showDialog } = useDialog();

  useEffect(() => {
    if (pendingInterrupt) {
      showDialog('interrupt', pendingInterrupt);
    }
  }, [pendingInterrupt]);

  const handleInterruptResolve = (response: unknown) => {
    if (pendingInterrupt) {
      sendInterruptResponse(pendingInterrupt.id, response);
    }
  };

  return (
    <GameLayout>
      {/* ... */}
      <InterruptOverlay
        interrupt={pendingInterrupt}
        onResolve={handleInterruptResolve}
      />
    </GameLayout>
  );
}
```
