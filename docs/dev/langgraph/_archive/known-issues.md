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

# LangGraph + CopilotKit Known Issues

Documentation of issues encountered integrating LangGraph agents with CopilotKit.

## threadId Not Reaching LangGraph Agent (v1.50.x)

**Issue**: Session ID from CopilotKit's `threadId` prop not reliably reaching `config.configurable.thread_id` in LangGraph nodes.

**Symptom**: Agent creates new sessions instead of using the session ID from the URL. The `config.configurable?.thread_id` is undefined in graph nodes.

**Cause**: The flow from CopilotKit provider's `threadId` prop through the AG-UI protocol to LangGraph's `config.configurable.thread_id` can be unreliable.

**Solution**: Pass sessionId via `useCopilotReadable` context (which reliably syncs to `state.copilotkit.context`):

```typescript
// Frontend: Pass sessionId via useCopilotReadable
import { useCopilotReadable } from "@copilotkit/react-core";

function ChatInterface({ sessionId }) {
  useCopilotReadable({
    description: "Current session ID for the game",
    value: sessionId,
  });
  // ...
}

// Agent: Extract from context with fallback chain
function extractSessionIdFromContext(context) {
  const item = context?.find((c) => c.description.toLowerCase().includes("session id"));
  return item?.value ?? null;
}

async function initializeNode(state, config) {
  // Priority: 1. context, 2. config.thread_id, 3. new UUID
  let sessionId = extractSessionIdFromContext(state.copilotkit?.context);
  if (!sessionId) sessionId = config.configurable?.thread_id;
  if (!sessionId) sessionId = crypto.randomUUID();
  // ...
}
```

---

## Custom State Fields Not Syncing (v1.50.x)

**Issue**: [GitHub #2962](https://github.com/CopilotKit/CopilotKit/issues/2962)

**Symptom**: Custom state fields defined in your `StateAnnotation` (like `gameSnapshot`, `sessionId`, etc.) are not synced to the frontend via `agent.state`. Only `messages` and `copilotkit` props sync automatically.

**Cause**: CopilotKit only auto-syncs the built-in state fields. Custom fields require explicit emission.

**Solution**: Use `copilotkitEmitState` to manually emit custom state:

```typescript
import { copilotkitEmitState } from "@copilotkit/sdk-js/langgraph";

async function myNode(state: MyState, config: RunnableConfig) {
  // ... do work ...

  // Explicitly emit custom state to frontend
  await copilotkitEmitState(config, {
    sessionId: state.sessionId,
    gameSnapshot: state.gameSnapshot,
    // ... other custom fields
  });

  return {
    /* state updates */
  };
}
```

**Frontend**: Access via `agent.state`:

```typescript
const { agent } = useAgent({ agentId: "myAgent" });
const myCustomField = (agent.state as MyState)?.gameSnapshot;
```

---

## Missing Type Declarations for `@copilotkit/sdk-js/langgraph`

**Symptom**: TypeScript error: `Could not find a declaration file for module '@copilotkit/sdk-js/langgraph'`

**Cause**: The package.json exports point to `./dist/langgraph.d.ts` but the file doesn't exist (only `./dist/langgraph/index.d.ts`).

**Workaround**: Create a local type declaration file:

```typescript
// src/copilotkit-sdk.d.ts
declare module "@copilotkit/sdk-js/langgraph" {
  import type { RunnableConfig } from "@langchain/core/runnables";

  export function copilotkitEmitState(
    config: RunnableConfig,
    state: Record<string, unknown>
  ): Promise<void>;

  export function copilotkitEmitMessage(config: RunnableConfig, message: string): Promise<void>;

  export function copilotkitCustomizeConfig(
    config: RunnableConfig,
    options?: {
      emitMessages?: boolean;
      emitToolCalls?: boolean | string | string[];
      emitIntermediateState?: Array<{
        stateKey: string;
        tool: string;
        toolArgument: string;
      }>;
    }
  ): RunnableConfig;

  export function copilotkitExit(config: RunnableConfig): Promise<void>;
}
```

---

## useAgent vs useCoAgent

**Issue**: Confusion about which hook to use and their differences.

| Feature  | useCoAgent               | useAgent (v2)               |
| -------- | ------------------------ | --------------------------- |
| Trigger  | Auto on `setState()`     | Manual `runAgent()`         |
| Import   | `@copilotkit/react-core` | `@copilotkit/react-core/v2` |
| Control  | Reactive/automatic       | Explicit/manual             |
| Use Case | Simple autonomous agents | GM-controlled flow          |

**Pattern for useAgent**:

```typescript
const { agent } = useAgent({ agentId: "rpgAgent" });

const handleSend = () => {
  // 1. Add message (required for graph input)
  agent.addMessage({
    id: crypto.randomUUID(),
    role: "user",
    content: userInput,
  });

  // 2. Run agent (no params - uses current messages)
  agent.runAgent();
};
```

---

## EmptyInputError with runAgent

**Issue**: [rogue-borg Handoff 125](../../../comps/rogue-borg/handoffs/125-USEAGENT-BLOCKER.md)

**Symptom**: `EmptyInputError: Received empty Command input` when calling `agent.runAgent()`.

**Cause**: LangGraph's `graph.invoke()` requires non-empty input. CopilotKit's `runAgent()` with no messages results in empty input.

**Solution**: Always add a message before calling `runAgent()`:

```typescript
// Add a trigger message (even if just for graph input)
agent.addMessage({
  id: crypto.randomUUID(),
  role: "user",
  content: userInput || "trigger",
});

await agent.runAgent();
```

---

## State Not Updating UI

**Symptom**: `agent.state` updates but component doesn't re-render.

**Solutions**:

1. **Check `updates` option** (default should work):

```typescript
const { agent } = useAgent({
  agentId: "myAgent",
  // Default: [OnMessagesChanged, OnStateChanged, OnRunStatusChanged]
});
```

2. **Subscribe manually** for debugging:

```typescript
useEffect(() => {
  const { unsubscribe } = agent.subscribe({
    onStateChanged: (state) => {
      console.log("State changed:", state);
    },
  });
  return unsubscribe;
}, [agent]);
```

3. **Track state locally** as fallback:

```typescript
const [trackedState, setTrackedState] = useState(null);

useEffect(() => {
  const { unsubscribe } = agent.subscribe({
    onRunFinalized: () => {
      setTrackedState(agent.state);
    },
  });
  return unsubscribe;
}, [agent]);
```

---

## Thread Already Running

**Symptom**: Error `Thread already running` when sending messages.

**Cause**: React Strict Mode double-renders or rapid successive calls.

**Solution**: Use a ref to guard against concurrent runs:

```typescript
const isRunningRef = useRef(false);

const handleSend = async () => {
  if (isRunningRef.current || agent.isRunning) return;

  isRunningRef.current = true;
  try {
    agent.addMessage({ ... });
    await agent.runAgent();
  } finally {
    isRunningRef.current = false;
  }
};
```

---

## References

- [CopilotKit LangGraph Docs](https://docs.copilotkit.ai/langgraph/)
- [CopilotKit Shared State](https://docs.copilotkit.ai/langgraph/shared-state)
- [useAgent API Reference](https://docs.copilotkit.ai/reference/hooks/useAgent)
- [rogue-borg Handoffs](../../../comps/rogue-borg/handoffs/) - Real-world debugging sessions
- [rogue-borg useAgent Docs](../../../comps/rogue-borg/docs/USEAGENT-AND-ABSTRACTAGENT.md)
