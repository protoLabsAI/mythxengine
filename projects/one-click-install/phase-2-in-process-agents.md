# Phase 2: In-Process Agent Execution

Replace LangGraph CLI with direct agent invocation for desktop deployments.

## Overview

The current architecture uses `@langchain/langgraph-cli` to serve agents on port 8123. This is a development tool unsuitable for desktop bundling because:

1. Requires Python runtime internally
2. Needs external Redis/Postgres for checkpointing
3. Has licensing concerns for redistribution

The agent graphs from `@mythxengine/agents` are pure JavaScript StateGraphs that can be invoked directly from Next.js API routes.

## Current Architecture

```
apps/agent/src/agent.ts:
┌────────────────────────────────────────────────────────────┐
│  import { createRPGGraph } from "@mythxengine/agents"          │
│                                                            │
│  const { graph } = createRPGGraph({                        │
│    sessionManager,                                         │
│    worldPackManager,                                       │
│    getAgent: createAgentForSession,                        │
│  });                                                       │
│                                                            │
│  export { graph };  // Exported for LangGraph CLI          │
└────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌────────────────────────────────────────────────────────────┐
│  LangGraph CLI (langgraph dev)                             │
│  - Serves HTTP API on port 8123                            │
│  - Manages checkpointing (requires Redis/Postgres)         │
│  - CopilotKit connects here                                │
└────────────────────────────────────────────────────────────┘
```

## Target Architecture

```
apps/web/src/app/api/agent/invoke/route.ts:
┌────────────────────────────────────────────────────────────┐
│  import { createRPGGraph } from "@mythxengine/agents"          │
│  import { MemorySaver } from "@langchain/langgraph"        │
│                                                            │
│  // In-memory checkpointer (no Redis/Postgres needed)      │
│  const checkpointer = new MemorySaver();                   │
│                                                            │
│  export async function POST(req) {                         │
│    const { graph } = createRPGGraph({ ... checkpointer }); │
│    const result = await graph.invoke(input, config);       │
│    return Response.json(result);                           │
│  }                                                         │
└────────────────────────────────────────────────────────────┘
```

## Implementation Steps

### Step 1: Add Dependencies to Web App

```bash
pnpm --filter @mythxengine/web add @langchain/langgraph @langchain/core
```

Note: `@mythxengine/agents` should already export everything needed.

### Step 2: Create Direct Invocation API Route

**File**: `apps/web/src/app/api/agent/invoke/route.ts`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { createRPGGraph, createRPGDeepAgent } from "@mythxengine/agents";
import { MemorySaver } from "@langchain/langgraph";
import { createInMemoryEventBus } from "@mythxengine/tools";

// Singleton instances for desktop mode
let graphInstance: ReturnType<typeof createRPGGraph> | null = null;
let checkpointer: MemorySaver | null = null;

function getGraphInstance() {
  if (!graphInstance) {
    checkpointer = new MemorySaver();

    // Import storage managers (these should be shared with existing code)
    const { sessionManager, worldPackManager } = require("@/lib/storage");

    graphInstance = createRPGGraph({
      sessionManager,
      worldPackManager,
      getAgent: async (sessionId: string, worldPackId?: string) => {
        return createRPGDeepAgent({
          sessionId,
          worldPackId,
          sessions: sessionManager,
          worldPacks: worldPackManager,
          eventBus: createInMemoryEventBus(),
          threadId: sessionId,
        });
      },
      checkpointer,
    });
  }
  return graphInstance;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      sessionId,
      worldPackId,
      messages,
      mode = "rpg", // 'rpg' | 'worldgen'
    } = body;

    if (!sessionId) {
      return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
    }

    const { graph } = getGraphInstance();

    const result = await graph.invoke(
      {
        messages,
        sessionId,
        worldPackId,
        mode,
      },
      {
        configurable: {
          thread_id: sessionId,
        },
      }
    );

    return NextResponse.json({
      success: true,
      messages: result.messages,
      sessionId: result.sessionId,
    });
  } catch (error) {
    console.error("[agent/invoke] Error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
```

### Step 3: Create Streaming Endpoint (Optional)

For real-time streaming responses in desktop mode.

**File**: `apps/web/src/app/api/agent/stream/route.ts`

```typescript
import { NextRequest } from "next/server";
import { createRPGGraph, createRPGDeepAgent } from "@mythxengine/agents";
import { MemorySaver } from "@langchain/langgraph";
import { createInMemoryEventBus } from "@mythxengine/tools";

// Reuse singleton pattern from invoke route
import { getGraphInstance } from "./invoke/route";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { sessionId, worldPackId, messages, mode = "rpg" } = body;

  const { graph } = getGraphInstance();

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        const streamResult = await graph.stream(
          { messages, sessionId, worldPackId, mode },
          { configurable: { thread_id: sessionId } }
        );

        for await (const chunk of streamResult) {
          const data = JSON.stringify(chunk) + "\n";
          controller.enqueue(encoder.encode(`data: ${data}\n`));
        }

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        console.error("[agent/stream] Error:", error);
        controller.error(error);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

### Step 4: Create Agent Mode Hook

**File**: `apps/web/src/hooks/use-rpg-agent.ts`

```typescript
import { useState, useCallback } from "react";
import { useCopilotAction } from "@copilotkit/react-core";

type AgentMode = "copilotkit" | "direct";

interface UseRPGAgentOptions {
  sessionId: string;
  worldPackId?: string;
}

interface AgentMessage {
  role: "user" | "assistant";
  content: string;
}

/**
 * Hook for interacting with RPG agent.
 * Automatically selects mode based on environment.
 *
 * - NEXT_PUBLIC_AGENT_MODE=copilotkit → Use CopilotKit (cloud)
 * - NEXT_PUBLIC_AGENT_MODE=direct → Use direct invocation (desktop)
 */
export function useRPGAgent({ sessionId, worldPackId }: UseRPGAgentOptions) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const mode: AgentMode = (process.env.NEXT_PUBLIC_AGENT_MODE as AgentMode) || "copilotkit";

  const invokeDirectly = useCallback(
    async (messages: AgentMessage[]) => {
      setIsLoading(true);
      setError(null);

      try {
        const response = await fetch("/api/agent/invoke", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            worldPackId,
            messages,
          }),
        });

        if (!response.ok) {
          const err = await response.json();
          throw new Error(err.error || "Agent invocation failed");
        }

        return await response.json();
      } catch (err) {
        setError(err instanceof Error ? err : new Error("Unknown error"));
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [sessionId, worldPackId]
  );

  // CopilotKit mode uses existing hooks
  // Direct mode uses our custom endpoint

  return {
    mode,
    isLoading,
    error,
    invoke: mode === "direct" ? invokeDirectly : undefined,
    // CopilotKit actions are registered separately via useCopilotAction
  };
}
```

### Step 5: Environment Configuration

**Desktop `.env.local`**:

```env
NEXT_PUBLIC_AGENT_MODE=direct
```

**Cloud `.env.local`** (unchanged):

```env
NEXT_PUBLIC_AGENT_MODE=copilotkit
COPILOTKIT_REMOTE_URL=http://localhost:8123
```

### Step 6: Update Frontend Components (If Needed)

If your chat components directly use CopilotKit, wrap them with mode detection:

```typescript
// apps/web/src/components/chat/RPGChat.tsx

import { useRPGAgent } from '@/hooks/use-rpg-agent';
import { CopilotChat } from '@copilotkit/react-ui'; // Existing

export function RPGChat({ sessionId, worldPackId }: Props) {
  const { mode, invoke, isLoading } = useRPGAgent({ sessionId, worldPackId });

  if (mode === 'copilotkit') {
    // Use existing CopilotKit integration
    return <CopilotChat {...props} />;
  }

  // Direct mode: custom chat UI
  return (
    <DirectChatUI
      onSend={invoke}
      isLoading={isLoading}
      {...props}
    />
  );
}
```

## Checkpointing Strategy

### Desktop (MemorySaver)

- In-memory storage
- State lost on app restart (acceptable for desktop use)
- No external dependencies

### Advanced: SQLite Checkpointer (Optional)

For persistent conversation history across app restarts:

```typescript
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import Database from "better-sqlite3";

const db = new Database("./data/checkpoints.db");
const checkpointer = new SqliteSaver(db);
```

Add dependency:

```bash
pnpm --filter @mythxengine/web add @langchain/langgraph-checkpoint-sqlite better-sqlite3
```

## Testing

### Test Direct Invocation

```bash
# Start web app in direct mode
NEXT_PUBLIC_AGENT_MODE=direct pnpm --filter @mythxengine/web dev

# Test the endpoint
curl -X POST http://localhost:3000/api/agent/invoke \
  -H "Content-Type: application/json" \
  -d '{
    "sessionId": "test-session",
    "messages": [{"role": "user", "content": "Roll a d20"}]
  }'
```

### Verify No External Dependencies

1. Stop any running LangGraph CLI server
2. Start web app with `NEXT_PUBLIC_AGENT_MODE=direct`
3. Verify agent responses work without port 8123

## Files to Create/Modify

| File                                         | Action                                    |
| -------------------------------------------- | ----------------------------------------- |
| `apps/web/package.json`                      | Add `@langchain/langgraph` if not present |
| `apps/web/src/app/api/agent/invoke/route.ts` | Create                                    |
| `apps/web/src/app/api/agent/stream/route.ts` | Create (optional)                         |
| `apps/web/src/hooks/use-rpg-agent.ts`        | Create                                    |
| `apps/web/src/lib/storage.ts`                | Create/export session/worldPack managers  |

## Migration Path

1. **Phase 2a**: Implement direct invocation endpoint
2. **Phase 2b**: Add mode detection hook
3. **Phase 2c**: Update UI components (if needed)
4. **Phase 2d**: Test end-to-end without LangGraph CLI

## Notes

- The `apps/agent` package remains for cloud deployments using LangGraph CLI
- Desktop deployments skip it entirely
- Both modes share the same `@mythxengine/agents` library

## Next Phase

Once in-process agents work, proceed to [Phase 3: Electron Shell](./phase-3-electron-shell.md).
