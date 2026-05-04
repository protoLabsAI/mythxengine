> **🚧 ARCHIVED — historical reference only.** This document
> describes the CopilotKit + LangGraph chat stack that was removed
> when chat moved off LangGraph onto Vercel AI SDK's `streamText`
> path. The graph, the deep agent, the COORDINATOR / GM_RESEARCHER /
> AI_PLAYER subagents, and the `/api/copilotkit` route described
> here no longer exist.
>
> For the current chat architecture, see
> [`docs/dev/langgraph/chat-architecture.md`](../chat-architecture.md).

---

# End-to-End Agent Flow Trace

This document traces a complete request from user input to rendered response.

---

## Quick Reference

```
User Input → CopilotKit → API Route → LangGraph Server → Graph Nodes → Deep Agent → Subagents → Tools → Events → WebSocket → UI
```

---

## 1. Frontend: User Sends Message

```
┌─────────────────────────────────────────────────────────────────┐
│  Browser: /world/{worldId}/session/{sessionId}                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ChatInterface.tsx                                              │
│    └── handleSend(userMessage)                                  │
│          │                                                      │
│          ├── agent.addMessage({ role: "user", content })        │
│          └── agent.runAgent()                                   │
│                                                                 │
│  useRpgAgent.ts (hook)                                          │
│    ├── useCopilotReadable("session id", sessionId)              │
│    ├── useCopilotReadable("world pack id", worldId)             │
│    └── useCoAgent({ name: "rpgAgent" })                         │
│                                                                 │
│  CopilotProvider (providers.tsx)                                │
│    ├── runtimeUrl="/api/copilotkit"                             │
│    ├── agent="rpgAgent"                                         │
│    └── threadId={sessionId}                                     │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ POST /api/copilotkit
                              │ Body: { messages, copilotkit: { context, actions }, threadId }
                              ▼
```

**Key Files:**

- `apps/web/src/components/chat-interface.tsx`
- `apps/web/src/hooks/use-rpg-agent.ts`
- `apps/web/src/app/providers.tsx`

---

## 2. API Route: CopilotKit Runtime

```
┌─────────────────────────────────────────────────────────────────┐
│  /api/copilotkit/route.ts                                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  export async function POST(req: Request) {                     │
│    const runtime = new CopilotRuntime({                         │
│      agents: {                                                  │
│        rpgAgent: new LangGraphAgent({                           │
│          deploymentUrl: "http://localhost:8123",                │
│          graphId: "rpgAgent",                                   │
│        }),                                                      │
│      },                                                         │
│    });                                                          │
│                                                                 │
│    return runtime.response(req, new OpenAIAdapter());           │
│  }                                                              │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ LangGraph Protocol
                              │ POST http://localhost:8123/threads/{threadId}/runs/stream
                              ▼
```

**Key Files:**

- `apps/web/src/app/api/copilotkit/route.ts`

---

## 3. LangGraph Server: Graph Dispatch

```
┌─────────────────────────────────────────────────────────────────┐
│  LangGraph Server (apps/agent)                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  langgraph.json                                                 │
│    └── graphs.rpgAgent = "./src/agent.ts:graph"                 │
│                                                                 │
│  agent.ts                                                       │
│    └── createRPGGraph({                                         │
│          sessionManager,      // PayloadSessionManager          │
│          worldPackManager,    // PayloadWorldPackManager        │
│          getAgent: (sid, wpid) => createAgentForSession(...)    │
│        })                                                       │
│                                                                 │
│  Thread Management:                                             │
│    ├── Looks up thread state from MemorySaver                   │
│    ├── Creates new thread if not exists                         │
│    └── Invokes graph with state + config                        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ Graph Execution
                              ▼
```

**Key Files:**

- `apps/agent/langgraph.json`
- `apps/agent/src/agent.ts`
- `apps/agent/src/storage.ts`

---

## 4. Graph Execution: Node Flow

```
┌─────────────────────────────────────────────────────────────────┐
│  StateGraph (packages/agents/src/graph/builder.ts)              │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│     START                                                       │
│       │                                                         │
│       ▼                                                         │
│  ┌─────────────┐                                                │
│  │routeFromStart│───── if !initialized ─────┐                   │
│  └─────────────┘                            │                   │
│         │                                   ▼                   │
│         │ if initialized           ┌──────────────┐             │
│         │                          │  initialize  │             │
│         │                          └──────────────┘             │
│         │                                   │                   │
│         │                    ┌──────────────┘                   │
│         ▼                    ▼                                  │
│  ┌─────────────────────────────┐                                │
│  │        rpg_agent            │◄────────────────┐              │
│  └─────────────────────────────┘                 │              │
│         │                                        │              │
│         ▼                                        │              │
│  ┌─────────────┐                                 │              │
│  │shouldContinue│                                │              │
│  └─────────────┘                                 │              │
│         │                                        │              │
│    ┌────┴────┐                                   │              │
│    │         │                                   │              │
│    ▼         ▼                                   │              │
│  ┌───┐  ┌────────────────┐                       │              │
│  │END│  │ wait_for_input │───────────────────────┘              │
│  └───┘  └────────────────┘                                      │
│           (if pendingInterrupt)                                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

**State Shape (RPGAgentStateAnnotation):**

```typescript
{
  messages: BaseMessageLike[],      // Conversation history
  sessionId: string | null,         // From URL/context
  worldPackId: string | null,       // From URL/context
  initialized: boolean,             // Session loaded?
  gameSnapshot: GameSnapshot | null,// Current game state
  pendingInterrupt: object | null,  // HITL interrupt
  pendingEvents: GameEventForSync[],// Events for frontend
  currentActivity: string | null,   // Loading indicator
  copilotkit: { context, actions }, // Frontend bindings
}
```

---

## 5. Initialize Node

```
┌─────────────────────────────────────────────────────────────────┐
│  initializeNode (builder.ts:250-373)                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. Skip if already initialized                                 │
│     if (state.initialized && state.sessionId) return {}         │
│                                                                 │
│  2. Extract IDs (priority order):                               │
│     ┌─────────────────────────────────────────────────────┐     │
│     │ a. state.sessionId (from previous run)              │     │
│     │ b. parseContextFromMessages() ← [SYSTEM:CONTEXT]    │     │
│     │ c. extractFromContext() ← useCopilotReadable        │     │
│     │ d. config.configurable.thread_id                    │     │
│     │ e. crypto.randomUUID() (fallback)                   │     │
│     └─────────────────────────────────────────────────────┘     │
│                                                                 │
│  3. Load or create session:                                     │
│     session = await sessionManager.get(sessionId)               │
│     if (!session) session = await sessionManager.getOrCreate()  │
│                                                                 │
│  4. Build gameSnapshot from session state                       │
│                                                                 │
│  5. Emit state to frontend:                                     │
│     await copilotkitEmitState(config, { gameSnapshot, ... })    │
│                                                                 │
│  6. Return: { sessionId, worldPackId, gameSnapshot, init: true }│
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## 6. RPG Agent Node

```
┌─────────────────────────────────────────────────────────────────┐
│  rpgAgentNode (builder.ts:378-550)                              │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  1. Get or create deep agent:                                   │
│     agent = await getAgentCached(sessionId, worldPackId)        │
│                                                                 │
│  2. Load session for context injection:                         │
│     session = await sessionManager.get(sessionId)               │
│     gameContext = buildGameContext(session)                     │
│                                                                 │
│  3. Enhance user message with context:                          │
│     "[GAME STATE]\n{gameContext}\n\n[PLAYER MESSAGE]\n{msg}"    │
│                                                                 │
│  4. Invoke deep agent:                                          │
│     result = await agent.invoke({ messages })                   │
│                                                                 │
│  5. Drain collected events:                                     │
│     collectedEvents = agent.drainEvents()                       │
│     pendingEvents = collectedEvents.map(busEventToGameEvent)    │
│                                                                 │
│  6. Update snapshot from session changes:                       │
│     gameSnapshot = buildGameSnapshot(updatedSession)            │
│                                                                 │
│  7. Emit final state:                                           │
│     await copilotkitEmitState(config, { gameSnapshot })         │
│                                                                 │
│  8. Return: { messages, gameSnapshot, pendingEvents }           │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ Deep Agent Invocation
                              ▼
```

---

## 7. Deep Agent: Subagent Delegation

```
┌─────────────────────────────────────────────────────────────────┐
│  RPGDeepAgent (rpg-deep-agent.ts)                               │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Creation (createRPGDeepAgent):                                 │
│    1. Create toolContext with sessions, worldPacks, eventBus    │
│    2. Convert shared tools to DynamicStructuredTool[]           │
│    3. Create subagents with filtered tools:                     │
│       ├── deep-roleplay (DEEP_ROLEPLAY_TOOLS)                   │
│       └── ai-player (AI_PLAYER_TOOLS)                           │
│    4. Detect game phase (session-selection/world-creation/etc)  │
│    5. Load system prompt (base + phase + tone + assist mode)    │
│    6. Filter COORDINATOR_TOOLS for main agent (includes         │
│       quick_research, batch_lookup for deterministic lookups)   │
│    7. Build middleware: [todoList, subagent, copilotkit]        │
│    8. Create agent with langchain.createAgent()                 │
│                                                                 │
│  Middleware Stack:                                              │
│    ┌─────────────────────────────────────────────────────┐      │
│    │ todoListMiddleware     - Task tracking              │      │
│    │ subagentMiddleware     - Delegation to subagents    │      │
│    │ copilotkitMiddleware   - Frontend integration       │      │
│    └─────────────────────────────────────────────────────┘      │
│                                                                 │
│  Tool Sets:                                                     │
│    COORDINATOR_TOOLS (main agent):                              │
│      load_session, load_world_summary, roll_dice, roll_test,    │
│      get_character, create_character, update_character, ...     │
│      quick_research, batch_lookup (deterministic lookups)       │
│                                                                 │
│    DEEP_ROLEPLAY_TOOLS (subagent):                              │
│      load_world_summary, get_npc, get_location, get_situation,  │
│      get_relationship, search_notes, ...                        │
│                                                                 │
│    AI_PLAYER_TOOLS (subagent):                                  │
│      roll_dice, roll_test, get_character, get_combat_state,     │
│      submit_ai_player_action, ...                               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ Tool Execution
                              ▼
```

**Key Files:**

- `packages/agents/src/rpg-deep-agent.ts`
- `packages/agents/src/subagents/llm-subagents.ts`

---

## 8. Tool Execution & Events

```
┌─────────────────────────────────────────────────────────────────┐
│  Shared Tools (packages/tools)                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Tool Handler Pattern:                                          │
│                                                                 │
│  export const rollDiceTool = defineSharedTool({                 │
│    name: "roll_dice",                                           │
│    inputSchema: RollDiceInputSchema,                            │
│    handler: async (input, ctx) => {                             │
│      // 1. Execute logic                                        │
│      const result = diceEngine.roll(input.expression);          │
│                                                                 │
│      // 2. Get session for seeded RNG                           │
│      const session = await ctx.sessions.get(input.sessionId);   │
│                                                                 │
│      // 3. Emit event to bus                                    │
│      ctx.eventBus.publish(Channels.dice(sessionId), {           │
│        type: EventTypes.DICE_ROLLED,                            │
│        payload: { expression, rolls, total }                    │
│      });                                                        │
│                                                                 │
│      // 4. Return result to agent                               │
│      return { expression, total, rolls };                       │
│    }                                                            │
│  });                                                            │
│                                                                 │
│  Event Flow:                                                    │
│    Tool → ctx.eventBus.publish()                                │
│      └── MemoryEventBusProvider                                 │
│            └── Subscribers notified                             │
│                  └── WebSocket adapter broadcasts               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ Events emitted
                              ▼
```

**Event Collection:** Tools emit to `EventCollector` which collects events during execution. After `agent.invoke()`, events are drained and added to `pendingEvents` state for CopilotKit sync.

---

## 9. Event Bus & WebSocket

```
┌─────────────────────────────────────────────────────────────────┐
│  Event Bus (apps/web/src/server/eventBus)                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Server-Side (server.ts):                                       │
│    const eventBus = getEventBus()  // Singleton                 │
│                                                                 │
│    // Subscribe WS clients to channels                          │
│    eventBus.subscribe(Channels.state(sessionId), (event) => {   │
│      ws.send(JSON.stringify(event))                             │
│    })                                                           │
│                                                                 │
│  Channels:                                                      │
│    session:{id}:state      - Game state updates                 │
│    session:{id}:chat       - Chat messages                      │
│    session:{id}:interrupt  - HITL interrupts                    │
│    session:{id}:agent      - Agent activity                     │
│    session:{id}:action     - Player actions                     │
│    session:{id}:dice       - Dice rolls                         │
│    world:{id}:gen          - World generation progress          │
│    imagegen:*:progress     - Image generation                   │
│                                                                 │
│  Role-Based Routing (NEW):                                      │
│    URL: /ws/game/{sessionId}?role=gm|player|shared&actorId=xxx  │
│    Connections tracked by: { gm: Set, players: Map, shared: Set }│
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ WebSocket messages
                              ▼
```

---

## 10. Frontend: Event Processing

```
┌─────────────────────────────────────────────────────────────────┐
│  Frontend Event Consumers                                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Path A: CopilotKit Agent State (Primary)                       │
│  ─────────────────────────────────────────                      │
│    useCoAgent("rpgAgent")                                       │
│      └── state.pendingEvents                                    │
│            └── useAgentEventConsumer()                          │
│                  └── GameStateContext.dispatch()                │
│                        ├── UPDATE_CHARACTER_HP                  │
│                        ├── UPDATE_COMBAT                        │
│                        └── UPDATE_TIME                          │
│                                                                 │
│  Path B: WebSocket EventBus (Fallback)                          │
│  ─────────────────────────────────────                          │
│    EventBusProvider({ sessionId, role, actorId })               │
│      └── WebSocket connection                                   │
│            └── useGameStateSync()                               │
│                  └── GameStateContext.dispatch()                │
│                                                                 │
│  Path C: CopilotKit Frontend Actions (Rich UI)                  │
│  ─────────────────────────────────────────────                  │
│    useGameEventActions()                                        │
│      ├── showDiceRoll     → DiceRollCard                        │
│      ├── showTestOutcome  → TestOutcomeCard                     │
│      ├── showAttackResult → AttackResultCard                    │
│      ├── showCharacterUpdate → CharacterUpdateCard              │
│      ├── showStressChange → StressChangeCard                    │
│      └── showClockTick    → ClockTickCard                       │
│                                                                 │
│  Deduplication:                                                 │
│    seenIdsRef in EventBusContext (last 1000 IDs)                │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ React re-render
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│  UI Components                                                  │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  GameStateContext provides:                                     │
│    ├── state.characters[]                                       │
│    ├── state.combat                                             │
│    ├── state.time                                               │
│    ├── state.clocks[]                                           │
│    └── state.participants[]                                     │
│                                                                 │
│  Components consume:                                            │
│    ├── CharacterPanel  → useGameState().state.characters        │
│    ├── CombatTracker   → useGameState().state.combat            │
│    ├── TimeDisplay     → useGameState().state.time              │
│    └── ChatMessages    → useCoAgent().messages                  │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## Current Gaps (TODO)

### ~~1. Tools → pendingEvents Not Wired~~ ✅ RESOLVED

**Solution Implemented:**

The EventCollector pattern was implemented to bridge the cross-process gap:

1. **EventCollector** (`packages/tools/src/context/event-collector.ts`):
   - Implements `IEventBus` interface
   - Collects events during tool execution instead of broadcasting
   - Provides `drain()` method to retrieve and clear events atomically

2. **RPG Deep Agent** (`packages/agents/src/rpg-deep-agent.ts`):
   - Uses `createEventCollector()` instead of `createInMemoryEventBus()`
   - Exposes `drainEvents()` method on the agent interface

3. **Graph Builder** (`packages/agents/src/graph/builder.ts`):
   - After `agent.invoke()`, calls `agent.drainEvents()`
   - Converts `BusEvent[]` to `GameEventForSync[]`
   - Adds events to `pendingEvents` in returned state

**Event Flow:**

```
Tool Execution → ctx.eventBus.publish() → EventCollector.events[]
                                              ↓
Agent returns ← agent.drainEvents() ← builder converts to GameEventForSync
                                              ↓
CopilotKit state.pendingEvents → Frontend useAgentEventConsumer()
```

### 2. Agent Not Calling Frontend Actions

Agent system prompt mentions frontend actions but doesn't reliably call them after tool execution.

**Fix:** Add explicit instruction in prompt:

```
After calling roll_dice, ALWAYS call showDiceRoll action with the results.
```

### 3. MemorySaver Not Durable

Agent state lost on server restart.

**Fix:** Migrate to PostgreSQL checkpointer.

### 4. Session ID Flow Fragile

Multiple fallbacks for session ID extraction indicate reliability issues.

**Fix:** Ensure `[SYSTEM:CONTEXT]` message is always injected by frontend.

---

## File Quick Reference

| Layer    | File                                               | Purpose                               |
| -------- | -------------------------------------------------- | ------------------------------------- |
| Frontend | `apps/web/src/hooks/use-rpg-agent.ts`              | CopilotKit hook                       |
| Frontend | `apps/web/src/contexts/EventBusContext.tsx`        | WebSocket client                      |
| Frontend | `apps/web/src/contexts/GameStateContext.tsx`       | Game state reducer                    |
| Frontend | `apps/web/src/hooks/use-game-event-actions.tsx`    | Frontend actions                      |
| API      | `apps/web/src/app/api/copilotkit/route.ts`         | CopilotKit endpoint                   |
| Server   | `apps/web/server.ts`                               | WebSocket server                      |
| Server   | `apps/web/src/server/eventBus/`                    | Event bus provider                    |
| Agent    | `apps/agent/src/agent.ts`                          | LangGraph entry                       |
| Agent    | `packages/agents/src/graph/builder.ts`             | Graph nodes                           |
| Agent    | `packages/agents/src/graph/deterministic-nodes.ts` | **NEW**: Pure function lookup nodes   |
| Agent    | `packages/agents/src/rpg-deep-agent.ts`            | Deep agent factory                    |
| Agent    | `packages/agents/src/subagents/llm-subagents.ts`   | Subagent definitions                  |
| Tools    | `packages/tools/src/`                              | Shared tool handlers                  |
| Tools    | `packages/tools/src/lookup/`                       | **NEW**: Deterministic entity lookups |
| Types    | `packages/types/src/snapshots.ts`                  | State/event types                     |
| Prompts  | `packages/prompts/src/raw/deep-agent/`             | System prompts                        |
