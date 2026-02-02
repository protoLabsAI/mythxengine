# State Management Patterns

Multi-context architecture from rogue-borg for managing game state, real-time events, and dialogs.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    CopilotProvider                       │
│  ┌───────────────────────────────────────────────────┐  │
│  │              GameStateProvider                     │  │
│  │  ┌─────────────────────────────────────────────┐  │  │
│  │  │            EventBusProvider                  │  │  │
│  │  │  ┌───────────────────────────────────────┐  │  │  │
│  │  │  │          DialogProvider                │  │  │  │
│  │  │  │  ┌─────────────────────────────────┐  │  │  │  │
│  │  │  │  │      InterruptProvider           │  │  │  │  │
│  │  │  │  │         <App />                  │  │  │  │  │
│  │  │  │  └─────────────────────────────────┘  │  │  │  │
│  │  │  └───────────────────────────────────────┘  │  │  │
│  │  └─────────────────────────────────────────────┘  │  │
│  └───────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

## GameStateContext

Manages session state with subscription model.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/context/GameStateContext.tsx`

### Pattern

```typescript
interface GameStateContextValue {
  state: SessionState | null;
  isInitialized: boolean;
  updateState: (updates: Partial<SessionState>) => Promise<void>;
  refresh: () => Promise<void>;
}

// Uses GameSession class internally for persistence
class GameSession {
  private state: SessionState;
  private subscribers: Set<(state: SessionState) => void>;

  subscribe(callback: (state: SessionState) => void) {
    this.subscribers.add(callback);
    return () => this.subscribers.delete(callback);
  }

  async updateState(updates: Partial<SessionState>) {
    this.state = { ...this.state, ...updates };
    this.notifySubscribers();
    await this.persist();
  }
}
```

### Usage

```typescript
const { state, updateState, refresh } = useGameState();

// Read state
const characters = state?.characters ?? [];
const combatActive = state?.combat?.active ?? false;

// Update state
await updateState({ gameTime: { day: 2, hour: 14, minute: 30 } });
```

## EventBusContext

Wraps WebSocket connection, provides typed event methods.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/context/EventBusContext.tsx`

### Pattern

```typescript
interface EventBusContextValue {
  isConnected: boolean;
  pendingInterrupt: PendingInterrupt | null;
  agentThinking: boolean;
  playerConnections: Map<string, boolean>;

  sendChatMessage: (message: ChatMessage) => void;
  sendStateUpdate: (updates: Record<string, unknown>) => void;
  sendInterrupt: (interrupt: PendingInterrupt) => void;
  sendInterruptResponse: (interruptId: string, response: unknown) => void;
}

// Uses reducer for state management
type EventBusAction =
  | { type: 'CONNECTED' }
  | { type: 'DISCONNECTED' }
  | { type: 'CHAT_MESSAGE'; payload: ChatMessage }
  | { type: 'STATE_UPDATE'; payload: Record<string, unknown> }
  | { type: 'INTERRUPT_REQUEST'; payload: PendingInterrupt }
  | { type: 'INTERRUPT_RESOLVED'; payload: string }
  | { type: 'AGENT_THINKING'; payload: boolean }
  | { type: 'PLAYER_CONNECTED'; payload: string }
  | { type: 'PLAYER_DISCONNECTED'; payload: string };
```

### WebSocket Message Types

```typescript
// Server → Client
interface ServerMessage {
  type: 'chat' | 'state' | 'interrupt' | 'agent_status' | 'player_status';
  payload: unknown;
  timestamp: number;
}

// Client → Server
interface ClientMessage {
  type: 'chat' | 'interrupt_response' | 'action';
  payload: unknown;
  sessionId: string;
}
```

## DialogContext

Manages dialog/modal stack with resolver pattern for async responses.

**Source:** `comps/rogue-borg/src/app/(frontend)/dashboard/context/DialogContext.tsx`

### Pattern

```typescript
type DialogType = 'interrupt' | 'confirmation' | 'info' | 'narrative_block_creation';

interface Dialog {
  id: string;
  type: DialogType;
  data: unknown;
  resolver?: (response: unknown) => void;
}

interface DialogContextValue {
  dialogs: Dialog[];
  currentDialog: Dialog | null;

  showDialog: (type: DialogType, data: unknown) => Promise<unknown>;
  hideDialog: (id: string) => void;
  respondToDialog: (id: string, response: unknown) => void;
}
```

### Usage

```typescript
const { showDialog, respondToDialog } = useDialog();

// Show confirmation dialog and wait for response
const confirmed = await showDialog('confirmation', {
  title: 'Delete Character?',
  message: 'This cannot be undone.',
});

// In dialog component
<Button onClick={() => respondToDialog(dialog.id, true)}>Confirm</Button>
<Button onClick={() => respondToDialog(dialog.id, false)}>Cancel</Button>
```

## InterruptContext

Specialized for game interrupts (player input requests from agent).

### Pattern

```typescript
interface InterruptContextValue {
  currentInterrupt: PendingInterrupt | null;
  resolveInterrupt: (response: unknown) => void;
  dismissInterrupt: () => void;
}

interface PendingInterrupt {
  id: string;
  type: InterruptType;
  characterId?: string;
  characterName?: string;
  message: string;
  options?: unknown;
  timeout?: number;
}
```

## Comparison with Current apps/web

| Aspect | Current | Target |
|--------|---------|--------|
| State | API fetch on agent completion | Subscription + real-time updates |
| WebSocket | Basic world gen progress | Full event bus (chat, state, interrupts) |
| Dialogs | None | Stacked dialogs with resolvers |
| Interrupts | None | Full interrupt system |

## Implementation Notes

### Order of Implementation

1. **GameStateContext** - Foundation, replace direct API fetching
2. **EventBusContext** - Enhance existing useEventBus hook
3. **DialogContext** - New, enables modals and confirmations
4. **InterruptContext** - New, consumes EventBus for interrupts

### Key Files to Reference

- `comps/rogue-borg/src/app/(frontend)/dashboard/context/GameStateContext.tsx`
- `comps/rogue-borg/src/app/(frontend)/dashboard/context/EventBusContext.tsx`
- `comps/rogue-borg/src/app/(frontend)/dashboard/context/DialogContext.tsx`
- `comps/rogue-borg/src/app/(frontend)/dashboard/hooks/useEventBus.ts`
