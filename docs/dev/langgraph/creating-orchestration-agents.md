# Creating Orchestration Agents

This guide documents the pattern for creating and registering new LangGraph orchestration agents in MythxEngine.

> **Scope.** Today the only production LangGraph agent is `worldGenAgent` (the deterministic world-pack generator). Chat itself runs on Vercel AI SDK's `streamText` path — see [`chat-architecture.md`](./chat-architecture.md). This guide covers the orchestration pattern in case you need to add a second LangGraph workflow (e.g. a long-running batch job, a multi-step generator, or a multiplayer relay coordinator).

## Overview

Orchestration agents are LangGraph `StateGraph` instances that coordinate complex workflows. They:

- Define state annotations for tracking progress
- Use nodes for processing steps (LLM calls, tool execution)
- Route between nodes based on state
- Are registered in `langgraph.json` for the LangGraph server (`apps/agent/`)

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         LANGGRAPH SERVER (apps/agent)                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  langgraph.json:                                                             │
│    {                                                                         │
│      "graphs": {                                                             │
│        "worldGenAgent": "./src/world-gen.ts:graph"                           │
│      }                                                                       │
│    }                                                                         │
│                                                                              │
│  Entry Points:                                                               │
│    world-gen.ts  → re-exports the workflow from @mythxengine/agents          │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       GRAPH BUILDERS (packages/agents)                       │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  graph/world-gen-workflow.ts → createWorldGenWorkflow()                      │
│                                                                              │
│  Each builder:                                                               │
│    1. Defines StateAnnotation (state shape + reducers)                       │
│    2. Creates node functions (LLM, tools, routing)                           │
│    3. Builds StateGraph with nodes and edges                                 │
│    4. Compiles with MemorySaver checkpointer                                 │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Coordinator vs Subagent Patterns

When building multi-agent systems, distinguish between **coordinators** and **subagents**:

### Coordinators

- Orchestrate workflow, delegate tasks to subagents
- **Restricted tool access**: Only task management, session, delegation tools
- Route between phases, handle errors, assemble final outputs

```typescript
// Coordinator tools - delegation and session management only
const COORDINATOR_TOOLS = [
  // Session management
  "load_session",
  "create_session",
  // Task delegation (for subagent dispatch)
  "delegate_task",
  // Result persistence (coordinator saves what subagents produce)
  "save_generation_result",
] as const;

// Domain-specific tools like generate_*, assemble_* belong to subagents
```

### Subagents

- Execute specific domain tasks (content generation, combat resolution, etc.)
- **Full domain tool access**: All tools needed for their specialization
- Return structured outputs via `responseFormat` for coordinator parsing

```typescript
// Subagent tools - full domain access
const CONTENT_GENERATOR_TOOLS = [
  "generate_archetypes",
  "generate_monsters",
  "generate_items",
  "save_generation_result",
] as const;
```

### Tool Filtering Pattern

Use `filterTools` to restrict coordinator tool access:

```typescript
import { toStructuredTools, filterTools } from "../tools/adapter.js";

// All available tools
const allTools = toStructuredTools(allSharedTools, () => toolContext);

// Coordinator gets restricted set
const coordinatorTools = filterTools(allTools, COORDINATOR_TOOLS as unknown as string[]);

// Subagents get domain-specific sets
const generatorTools = filterTools(allTools, CONTENT_GENERATOR_TOOLS as unknown as string[]);
```

### Structured Outputs with responseFormat

For coordinator-subagent communication, use `responseFormat` to ensure parseable outputs:

```typescript
const model = getModelForRole("content-generator", { temperature: 0.7 });

// Subagent returns structured JSON
const response = await model.invoke(messages, {
  responseFormat: { type: "json_object" },
});
```

### Testing Coordinator Restrictions

```typescript
// Verify coordinator doesn't have domain tools
test("coordinator has restricted tools", () => {
  const tools = filterTools(allTools, COORDINATOR_TOOLS);
  const toolNames = tools.map((t) => t.name);

  expect(toolNames).toContain("load_session");
  expect(toolNames).not.toContain("generate_archetypes");
  expect(toolNames).not.toContain("generate_monsters");
});
```

## Step-by-Step: Creating a New Agent

### 1. Create the Graph Builder

Create a new file in `packages/agents/src/graph/`:

```typescript
// packages/agents/src/graph/my-agent-builder.ts

import { z } from "zod";
import { RunnableConfig } from "@langchain/core/runnables";
import { AIMessage, HumanMessage, type BaseMessageLike } from "@langchain/core/messages";
import { MemorySaver, START, StateGraph, END, Annotation } from "@langchain/langgraph";
import { ChatAnthropic } from "@langchain/anthropic";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import type { ISessionManager, IWorldPackManager } from "@mythxengine/types";
import { allSharedTools, createLangGraphContext, createInMemoryEventBus } from "@mythxengine/tools";
import { toStructuredTools, filterTools } from "../tools/adapter.js";
import { DEFAULT_MODELS, getModelForRole } from "../config/llm-config.js";

// ============================================================================
// State Definition
// ============================================================================

export const MyAgentStateAnnotation = Annotation.Root({
  // Messages accumulate (reducer concatenates)
  messages: Annotation<BaseMessageLike[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),

  // Simple values replace (reducer returns next)
  initialized: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => false,
  }),

  // Add your custom state fields
  myCustomField: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
});

export type MyAgentState = typeof MyAgentStateAnnotation.State;

// ============================================================================
// Configuration
// ============================================================================

export interface MyAgentGraphConfig {
  sessionManager: ISessionManager;
  worldPackManager: IWorldPackManager;
}

// ============================================================================
// Constants
// ============================================================================

// Tools this agent can use (must match names in @mythxengine/tools)
const MY_AGENT_TOOLS = ["tool_name_1", "tool_name_2"] as const;

// ============================================================================
// ToolNode Wrapper (Required for StateGraph)
// ============================================================================

/**
 * Wrap ToolNode for StateGraph compatibility.
 * ToolNode expects { messages: BaseMessage[] } but StateGraph passes full state.
 */
function createToolExecutionNode(tools: ReturnType<typeof toStructuredTools>) {
  const toolNode = new ToolNode(tools);
  return async function toolExecutionNode(
    state: MyAgentState,
    config: RunnableConfig
  ): Promise<Partial<MyAgentState>> {
    const result = await toolNode.invoke({ messages: state.messages }, config);
    return { messages: result.messages || [] };
  };
}

// ============================================================================
// Node Functions
// ============================================================================

function createAgentNode(tools: ReturnType<typeof toStructuredTools>) {
  // Use centralized model config - never hardcode model IDs
  const model = getModelForRole("orchestrator", { temperature: 0.7 }).bindTools(tools);

  return async function agentNode(
    state: MyAgentState,
    _config: RunnableConfig
  ): Promise<Partial<MyAgentState>> {
    // Build messages for the model
    const response = await model.invoke(state.messages);

    return {
      messages: [response],
      initialized: true,
    };
  };
}

// ============================================================================
// Routing Functions
// ============================================================================

function routeAfterAgent(state: MyAgentState): string {
  const lastMessage = state.messages[state.messages.length - 1];
  const aiMessage = lastMessage as { tool_calls?: unknown[] };

  // If there are tool calls, go to tools node
  if (aiMessage.tool_calls && aiMessage.tool_calls.length > 0) {
    return "tools";
  }

  return END;
}

function routeAfterTools(_state: MyAgentState): string {
  return "agent"; // Always go back to agent after tools
}

// ============================================================================
// Graph Builder
// ============================================================================

export function buildMyAgentStateGraph(config: MyAgentGraphConfig) {
  // Create tool context for shared tools
  const toolContext = createLangGraphContext({
    sessions: config.sessionManager,
    worldPacks: config.worldPackManager,
    getRules: async () => ({ rules: {} }),
    eventBus: createInMemoryEventBus(),
  });

  // Convert and filter tools
  const structuredTools = toStructuredTools(allSharedTools, () => toolContext);
  const myTools = filterTools(structuredTools, MY_AGENT_TOOLS as unknown as string[]);

  // Create tool node - IMPORTANT: wrap ToolNode for StateGraph compatibility
  // ToolNode expects { messages: BaseMessage[] } but StateGraph passes full state
  const toolExecutionNode = createToolExecutionNode(myTools);

  // Build the graph
  const workflow = new StateGraph(MyAgentStateAnnotation)
    .addNode("agent", createAgentNode(myTools))
    .addNode("tools", toolExecutionNode)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", routeAfterAgent, {
      tools: "tools",
      [END]: END,
    })
    .addConditionalEdges("tools", routeAfterTools, {
      agent: "agent",
    });

  // Compile with memory checkpointer
  const memory = new MemorySaver();
  return workflow.compile({ checkpointer: memory });
}

/**
 * Factory function that returns the compiled graph
 */
export function createMyAgentGraph(config: MyAgentGraphConfig) {
  const graph = buildMyAgentStateGraph(config);
  return { graph };
}
```

### 2. Export from Graph Index

Add to `packages/agents/src/graph/index.ts`:

```typescript
export * from "./my-agent-builder.js";
```

### 3. Create Entry Point in apps/agent

Create `apps/agent/src/my-agent.ts`:

```typescript
/**
 * My Agent Graph
 *
 * Entry point for LangGraph server registration.
 */

import { createMyAgentGraph } from "@mythxengine/agents";
import { sessionManager, worldPackManager } from "./storage.js";

const { graph } = createMyAgentGraph({
  sessionManager,
  worldPackManager,
});

export { graph };
```

### 4. Register in langgraph.json

Update `apps/agent/langgraph.json`:

```json
{
  "graphs": {
    "worldGenAgent": "./src/world-gen.ts:graph",
    "myAgent": "./src/my-agent.ts:graph"
  }
}
```

### 5. Build and Restart

```bash
# Build all packages
pnpm build

# Restart the agent server
cd apps/agent && pnpm dev
```

## Calling the Agent

### From API Routes (Server-Sent Events)

```typescript
// apps/web/src/app/api/my-endpoint/route.ts

const response = await fetch(`${deploymentUrl}/runs/stream`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    assistant_id: "myAgent", // Must match langgraph.json key
    input: {
      messages: [{ role: "user", content: "..." }],
    },
    config: {
      configurable: {
        thread_id: sessionId,
        // Custom config fields available in RunnableConfig
      },
    },
  }),
});
```

### From a Hook (client-side polling)

For long-running graphs the client typically POSTs to a thin
`/api/...` route that proxies to `/runs/stream`, then either:

- Reads the SSE stream directly (for live progress UI), or
- Polls a status endpoint (for fire-and-forget batch jobs)

See `apps/web/src/hooks/use-world-gen-agent.ts` for the pattern in
practice — it owns the start / poll / cancel lifecycle and surfaces
progress via React state.

## State Annotation Patterns

### Accumulating State (Messages)

```typescript
messages: Annotation<BaseMessageLike[]>({
  reducer: (prev, next) => [...prev, ...next],  // Concatenate
  default: () => [],
}),
```

### Replacing State (Simple Values)

```typescript
phase: Annotation<"idle" | "running" | "complete">({
  reducer: (_, next) => next,  // Replace with new value
  default: () => "idle",
}),
```

### Merging State (Objects)

```typescript
metadata: Annotation<Record<string, unknown>>({
  reducer: (prev, next) => ({ ...prev, ...next }),  // Shallow merge
  default: () => ({}),
}),
```

**Shallow vs Deep Merge**: The spread operator does shallow merge - nested objects are replaced entirely, not merged recursively. This is generally preferred for LangGraph because:

- State updates should be explicit and atomic
- Avoids subtle bugs with array merging behavior
- If you need to update nested data, provide the full object

If you truly need deep merge for complex nested structures:

```typescript
import { mergeWith } from "lodash-es";

metadata: Annotation<Record<string, unknown>>({
  reducer: (prev, next) => mergeWith({}, prev, next, (objValue, srcValue) => {
    // Arrays: replace instead of element-wise merge
    if (Array.isArray(srcValue)) return srcValue;
    // null: explicitly clears the key
    if (srcValue === null) return undefined;
  }),
  default: () => ({}),
}),
```

For most agents (like world gen), shallow merge is sufficient since state fields are discrete values (`phase`, `progress`, `error`), not deeply nested structures.

## Graph Patterns

### Agent + Tools Loop

```
START → agent → (tool_calls?) → tools → agent → ... → END
```

```typescript
workflow
  .addNode("agent", agentNode)
  .addNode("tools", toolNode)
  .addEdge(START, "agent")
  .addConditionalEdges("agent", routeAfterAgent, {
    tools: "tools",
    [END]: END,
  })
  .addConditionalEdges("tools", routeAfterTools, {
    agent: "agent",
  });
```

### Initialize + Main Loop

```
START → (initialized?) → initialize → main → ... → END
```

```typescript
workflow
  .addNode("initialize", initNode)
  .addNode("main", mainNode)
  .addConditionalEdges(START, routeFromStart, {
    initialize: "initialize",
    main: "main",
  })
  .addEdge("initialize", "main")
  .addConditionalEdges("main", shouldContinue, {
    main: "main",
    [END]: END,
  });
```

## Existing Agents

| Agent           | Graph ID        | Entry Point    | Builder                       |
| --------------- | --------------- | -------------- | ----------------------------- |
| World Gen Agent | `worldGenAgent` | `world-gen.ts` | `graph/world-gen-workflow.ts` |

## Model Configuration

**IMPORTANT**: Never hardcode model IDs. Always use the centralized config from `@mythxengine/agents`.

### Available Models

```typescript
import { DEFAULT_MODELS } from "../config/llm-config.js";

// DEFAULT_MODELS has three tiers:
DEFAULT_MODELS.fast; // "claude-haiku-4-5" - Quick, low cost
DEFAULT_MODELS.smart; // "claude-sonnet-4-5" - Balanced capability
DEFAULT_MODELS.creative; // "claude-sonnet-4-5" - High temperature for creativity
```

### Role-Based Selection

For fine-grained control, use `getModelForRole`:

```typescript
import { getModelForRole } from "../config/llm-config.js";

// Get model configured for a specific agent role
const model = getModelForRole("world-generator"); // Uses smart + temp 0.8
const deepRoleplay = getModelForRole("deep-roleplay"); // Uses creative + temp 0.9
```

### Environment Overrides

Models can be overridden via environment variables:

```bash
# Category overrides
RPG_MODEL_FAST=claude-haiku-4-5
RPG_MODEL_SMART=claude-sonnet-4-5
RPG_MODEL_CREATIVE=claude-sonnet-4-5

# Role-specific overrides (takes precedence)
RPG_MODEL_ORCHESTRATOR=claude-opus-4
RPG_MODEL_WORLD_GENERATOR=claude-sonnet-4-5
```

## Debugging

### Check Graph Registration

```bash
# With agent server running
curl http://localhost:8123/info
```

### View Agent Logs

Agent logs appear in the terminal running `pnpm dev` in `apps/agent`.

### Common Issues

1. **"Assistant not found"**: Graph ID in API call doesn't match `langgraph.json`
2. **Build errors**: Run `pnpm build` after changes to `packages/agents`
3. **Tool not found**: Tool name in `MY_AGENT_TOOLS` doesn't match `@mythxengine/tools`
4. **"MODEL_NOT_FOUND" (404)**: Hardcoded invalid model ID. Always use `DEFAULT_MODELS` from config:

   ```typescript
   // WRONG - hardcoded, may be invalid
   model: "claude-sonnet-4-5-20250514";

   // CORRECT - uses centralized config
   import { DEFAULT_MODELS } from "../config/llm-config.js";
   model: DEFAULT_MODELS.smart;
   ```

5. **"ToolNode only accepts BaseMessage[]"**: ToolNode expects `{ messages: BaseMessage[] }` but StateGraph passes the full state. Wrap it:

   ```typescript
   // WRONG - direct ToolNode in StateGraph
   .addNode("tools", new ToolNode(tools))

   // CORRECT - wrap ToolNode to extract messages from state
   function createToolExecutionNode(tools) {
     const toolNode = new ToolNode(tools);
     return async function(state, config) {
       const result = await toolNode.invoke({ messages: state.messages }, config);
       return { messages: result.messages || [] };
     };
   }
   .addNode("tools", createToolExecutionNode(tools))
   ```
