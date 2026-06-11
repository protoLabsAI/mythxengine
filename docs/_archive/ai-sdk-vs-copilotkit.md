> **ARCHIVED 2026-06-10** — migration research that concluded: the CopilotKit → Vercel AI SDK migration shipped (the `/api/chat` path is AI SDK). Superseded by `docs/dev/langgraph/chat-architecture.md` for the current chat flow.

# Vercel AI SDK vs CopilotKit: Migration Research

**Document purpose**: Planning guide for migrating MythxEngine from CopilotKit + LangGraph to Vercel AI SDK.

**AI SDK version researched**: `ai@6.0.128` / `@ai-sdk/react@3.0.130` (as of March 2026)

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [AI SDK Architecture Overview](#2-ai-sdk-architecture-overview)
3. [The `useChat` Hook vs `CopilotChat`](#3-the-usechat-hook-vs-copilotchat)
4. [Tool Calling and Custom UI Rendering](#4-tool-calling-and-custom-ui-rendering)
5. [Provider Abstraction](#5-provider-abstraction)
6. [Multi-Step Agentic Flows](#6-multi-step-agentic-flows)
7. [Blocking Interactive Actions](#7-blocking-interactive-actions)
8. [Key Advantages over CopilotKit](#8-key-advantages-over-copilotkit)
9. [Migration Considerations for MythxEngine](#9-migration-considerations-for-mythxengine)
10. [MythxEngine-Specific Migration Map](#10-mythxengine-specific-migration-map)
11. [Gotchas and Caveats](#11-gotchas-and-caveats)
12. [Recommendation](#12-recommendation)

---

## 1. Executive Summary

Vercel AI SDK (`ai` + `@ai-sdk/react`) is a thin, composable TypeScript toolkit for building AI chat interfaces. It provides a minimal set of primitives — `streamText` on the server, `useChat` on the client — with no opinion about layout, styling, or agent orchestration. The SDK is currently at major version 6 (package `ai@6.x`, `@ai-sdk/react@3.x`) and is fully compatible with Next.js 15 and React 19.

The migration from CopilotKit to AI SDK is **architecturally tractable** but requires rethinking two key systems:

1. **Agent orchestration**: CopilotKit currently delegates to a remote LangGraph deployment. AI SDK has no LangGraph adapter; the agent loop must be brought server-side into a Next.js API route, or a custom HTTP transport can be written to call an external agent.

2. **Interactive actions** (`renderAndWaitForResponse`): CopilotKit provides a first-class primitive for blocking the agent until the player responds. AI SDK achieves the same through **client-side tools** (tools defined without an `execute` function), which render inline UI and unblock the agent via `addToolOutput`. The mechanic is equivalent — just expressed differently.

Everything else — markdown rendering, custom message components, streaming, inline tool cards — is significantly simpler and more controllable with AI SDK.

---

## 2. AI SDK Architecture Overview

### Packages

| Package             | Role                                                                                                                 | Import pattern                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `ai`                | Core: `streamText`, `generateText`, `tool()`, `UIMessage`, `convertToModelMessages`, `DefaultChatTransport`, helpers | `import { streamText } from 'ai'`               |
| `@ai-sdk/react`     | React hooks: `useChat`, `useCompletion`, `useObject`                                                                 | `import { useChat } from '@ai-sdk/react'`       |
| `@ai-sdk/anthropic` | Anthropic provider                                                                                                   | `import { anthropic } from '@ai-sdk/anthropic'` |
| `@ai-sdk/openai`    | OpenAI provider                                                                                                      | `import { openai } from '@ai-sdk/openai'`       |

All providers implement the same `LanguageModel` interface, so switching providers is a one-line change.

### Core Concepts

```
User sends message
       │
       ▼
useChat (client)  ──POST /api/chat──►  API route (Next.js)
       │                                      │
       │                               streamText({
       │                                 model,
       │                                 messages,    ← converted from UIMessage[]
       │                                 tools,       ← defined with Zod schemas
       │                                 stopWhen,    ← agent loop control
       │                               })
       │                                      │
       │◄── SSE data stream ─────────────────┘
       │    (tool-input-start, tool-input-delta,
       │     tool-input-available, tool-output-available,
       │     text-delta, finish)
       │
messages[].parts  ← reconstructed by useChat
       │
       ▼
Render: switch(part.type) → custom React components
```

### Stream Protocol

AI SDK uses a **data stream** (SSE) by default. Each event is a JSON object with a `type` field. The server sends the stream via `result.toUIMessageStreamResponse()`, which sets the required `x-vercel-ai-ui-message-stream: v1` header. The client's `useChat` hook consumes it automatically.

Tool call events in the stream:

```
data: {"type":"tool-input-start","toolCallId":"tc_1","toolName":"showDiceRoll"}
data: {"type":"tool-input-delta","toolCallId":"tc_1","inputTextDelta":"{\"expression\":"}
data: {"type":"tool-input-available","toolCallId":"tc_1","toolName":"showDiceRoll","input":{"expression":"2d6+3","rolls":[4,2],"total":9}}
data: {"type":"tool-output-available","toolCallId":"tc_1","output":"displayed"}
data: [DONE]
```

---

## 3. The `useChat` Hook vs `CopilotChat`

### CopilotKit's current approach in MythxEngine

`SoloView.tsx` uses `<CopilotChat>` with custom renderers:

```tsx
<CopilotChat
  AssistantMessage={PixelAssistantMessage}
  UserMessage={PixelUserMessage}
  Input={PixelChatInput}
/>
```

`CopilotChat` is a fully assembled UI component with internal state. You can inject custom sub-components, but you cannot control the overall message list rendering or inject arbitrary React into individual messages without using `useCopilotAction`'s `render` callback.

`PixelAssistantMessage` accesses `message.generativeUI?.()` — a CopilotKit-specific callback that returns the rendered action cards. This is the bridge between tool calls and inline UI.

### AI SDK's approach

`useChat` is a **state management hook only** — it returns `messages` and `sendMessage`, but renders nothing itself. You own the entire render tree:

```tsx
// Complete chat UI — you own everything
const { messages, sendMessage, status, stop, addToolOutput } = useChat({
  transport: new DefaultChatTransport({ api: "/api/chat" }),
  sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
  async onToolCall({ toolCall }) {
    // Handle client-side tools (location fetch, etc.)
  },
});

return (
  <div>
    {messages.map((msg) => (
      <div key={msg.id}>
        {msg.role === "user" ? <UserBubble /> : null}
        {msg.parts.map((part, i) => {
          switch (part.type) {
            case "text":
              return <PixelAssistantMessage key={i} text={part.text} />;
            case "tool-showDiceRoll":
              return <DiceRollCard key={i} {...part.input} />;
            case "tool-showDialogue":
              if (part.state === "input-available") {
                return (
                  <DialogueStage
                    key={i}
                    content={part.input}
                    onSelect={(r) =>
                      addToolOutput({
                        tool: "showDialogue",
                        toolCallId: part.toolCallId,
                        output: r,
                      })
                    }
                  />
                );
              }
              return null;
            // ... etc
          }
        })}
      </div>
    ))}
    <PixelChatInput onSend={(text) => sendMessage({ text })} isLoading={status === "streaming"} />
  </div>
);
```

### `useChat` return values (AI SDK v6)

| Value                     | Type                                               | Description                                         |
| ------------------------- | -------------------------------------------------- | --------------------------------------------------- |
| `messages`                | `UIMessage[]`                                      | Full conversation history with typed `parts` arrays |
| `sendMessage`             | `(opts: { text, files?, ...}) => void`             | Submit user message                                 |
| `status`                  | `'submitted' \| 'streaming' \| 'ready' \| 'error'` | Current streaming state                             |
| `stop`                    | `() => void`                                       | Abort the current stream                            |
| `regenerate`              | `() => void`                                       | Re-run last assistant turn                          |
| `addToolOutput`           | `(opts) => void`                                   | Provide result for a client-side tool               |
| `addToolApprovalResponse` | `(opts) => void`                                   | For server-side approval-gated tools                |
| `setMessages`             | `(msgs) => void`                                   | Directly modify message history                     |
| `error`                   | `Error \| null`                                    | Last error                                          |
| `resumeStream`            | `() => void`                                       | Resume after network interruption                   |

### Message structure (`UIMessage`)

```typescript
interface UIMessage {
  id: string;
  role: "user" | "assistant";
  parts: MessagePart[];
  metadata?: Record<string, unknown>;
}

// Parts can be:
type MessagePart =
  | { type: "text"; text: string }
  | { type: "reasoning"; reasoning: string }
  | { type: "source-url"; url: string; title?: string }
  | { type: "file"; mediaType: string; url: string }
  | {
      type: `tool-${string}`;
      toolCallId: string;
      state: ToolPartState;
      input: unknown;
      output?: unknown;
      errorText?: string;
    };
```

Tool parts are **typed by tool name**. For a tool named `showDiceRoll`, the part type is `tool-showDiceRoll`. TypeScript infers `part.input` as the Zod-inferred type of that tool's `inputSchema`.

Tool part states:

- `input-streaming` — inputs are still being generated (stream partial JSON)
- `input-available` — inputs fully received, tool not yet executed
- `output-available` — tool has executed, result is available
- `output-error` — execution failed
- `approval-requested` — waiting for `addToolApprovalResponse` (server-approval flow)

---

## 4. Tool Calling and Custom UI Rendering

### Defining tools (server side)

```typescript
// app/api/chat/route.ts
import { streamText, convertToModelMessages, UIMessage, stepCountIs } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();

  const result = streamText({
    model: anthropic("claude-sonnet-4-6"),
    system: `You are the Game Master...`,
    messages: await convertToModelMessages(messages),

    tools: {
      // Display tool — executes server-side, renders client-side
      showDiceRoll: {
        description: "Display a dice roll result card",
        inputSchema: z.object({
          expression: z.string(),
          rolls: z.array(z.number()),
          total: z.number(),
          critical: z.enum(["success", "failure"]).optional(),
        }),
        execute: async ({ expression, rolls, total, critical }) => {
          // Server-side execution: just acknowledge
          return { displayed: true };
        },
      },

      // Interactive tool — NO execute, blocks until player responds
      showDialogue: {
        description: "Show NPC dialogue and wait for player response",
        inputSchema: z.object({
          npcName: z.string(),
          text: z.string(),
          responses: z.array(z.string()),
        }),
        // No execute function — this becomes a client-side tool
      },
    },

    stopWhen: stepCountIs(10), // Max agent steps
  });

  return result.toUIMessageStreamResponse();
}
```

### Rendering tool calls (client side)

The fundamental pattern is a `switch` on `part.type` inside `message.parts.map()`. This is the AI SDK equivalent of CopilotKit's `useCopilotAction({ render })`:

```tsx
// In your message renderer
{
  message.parts.map((part, i) => {
    switch (part.type) {
      case "text":
        return <MarkdownText key={i}>{part.text}</MarkdownText>;

      case "tool-showDiceRoll":
        // Server-executed tool — just render the result
        if (part.state === "output-available") {
          return <DiceRollCard key={i} {...part.input} />;
        }
        if (part.state === "input-streaming") {
          return (
            <div key={i} className="animate-pulse">
              Rolling...
            </div>
          );
        }
        return null;

      case "tool-showTestOutcome":
        if (part.state === "output-available") {
          return <TestOutcomeCard key={i} {...part.input} />;
        }
        return null;

      // For ALL display tools: same pattern
      case "tool-showAttackResult":
      case "tool-showCharacterUpdate":
      case "tool-showStressChange":
      case "tool-showClockTick":
      case "tool-showRestResult":
      case "tool-showInventoryChange":
      case "tool-showSceneImage":
      case "tool-showPortrait":
      case "tool-showItemArt":
        if (part.state === "output-available") {
          // part.input is fully typed from the tool's inputSchema
          return renderDisplayTool(part.type, part.input, i);
        }
        return null;

      default:
        return null;
    }
  });
}
```

### Comparison: CopilotKit `useCopilotAction` vs AI SDK tool parts

| Feature                    | CopilotKit                                                                  | AI SDK                                                        |
| -------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Registration               | `useCopilotAction({ name, render })` — React hook called at component mount | Tool defined on server in `streamText({ tools })`             |
| Render target              | Injects into CopilotChat's message list via `message.generativeUI?.()`      | You render directly via `message.parts` in your own component |
| Typing                     | Loose — `args` is `Record<string, unknown>`, manual casting needed          | Strict — TypeScript infers `part.input` from Zod schema       |
| Streaming inputs           | Available via `status` parameter in render function                         | `part.state === 'input-streaming'` with partial `part.input`  |
| Multiple tools per message | Handled by CopilotKit                                                       | Native — `message.parts` can have multiple tool parts         |
| Tool execution             | `handler: async () => {}` (no-op for display tools)                         | `execute` function or omit for client-side                    |

---

## 5. Provider Abstraction

### The `LanguageModel` interface

Every provider (Anthropic, OpenAI, Google, etc.) implements `LanguageModel`. You pass this to `streamText`, `generateText`, etc. Changing providers is a one-line swap:

```typescript
// Before
import { anthropic } from "@ai-sdk/anthropic";
const model = anthropic("claude-sonnet-4-6");

// After — same interface
import { openai } from "@ai-sdk/openai";
const model = openai("gpt-4o");
```

### Provider registry for runtime switching

```typescript
import { createProviderRegistry } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";

export const registry = createProviderRegistry({ anthropic, openai });

// Use by string ID
const model = registry.languageModel("anthropic:claude-sonnet-4-6");
// or
const model = registry.languageModel("openai:gpt-4o");
```

### Custom provider for aliases

```typescript
import { customProvider } from "ai";
import { anthropic } from "@ai-sdk/anthropic";

export const gameModels = customProvider({
  languageModels: {
    "gm-fast": anthropic("claude-haiku-4-5"),
    "gm-smart": anthropic("claude-sonnet-4-6"),
    "gm-complex": anthropic("claude-opus-4-6"),
    worldgen: anthropic("claude-opus-4-6"),
  },
  fallbackProvider: anthropic,
});

// In API routes:
const model = gameModels.languageModel("gm-smart");
```

This is a clean pattern for MythxEngine — decouple model names from provider details, swap underlying models in one place without touching route handlers.

### Middleware

Providers can be wrapped with `wrapLanguageModel` for cross-cutting concerns:

```typescript
import { wrapLanguageModel } from "ai";

const loggingModel = wrapLanguageModel({
  model: anthropic("claude-sonnet-4-6"),
  middleware: {
    wrapStream: async ({ doStream, params }) => {
      console.log("Starting stream with", params);
      const result = await doStream(params);
      return result;
    },
  },
});
```

---

## 6. Multi-Step Agentic Flows

### How CopilotKit currently works

MythxEngine delegates to a **remote LangGraph deployment** at `LANGGRAPH_DEPLOYMENT_URL`. The `CopilotRuntime` acts as a proxy: it forwards messages from the frontend to the LangGraph agent via the AG-UI protocol. The agent orchestrates tool calls in Python/LangGraph, and CopilotKit surfaces results back to the frontend.

This means the "agent loop" (decide → call tool → observe → decide again) lives outside the Next.js process, in a separate LangGraph server.

### AI SDK's agent loop

AI SDK handles the agent loop **inside the `streamText` call** via `stopWhen`:

```typescript
import { streamText, stepCountIs, convertToModelMessages } from "ai";

const result = streamText({
  model: anthropic("claude-sonnet-4-6"),
  messages: await convertToModelMessages(messages),
  tools: {
    rollDice: {
      inputSchema: z.object({ expression: z.string() }),
      execute: async ({ expression }) => {
        return rollDiceExpression(expression); // Pure function from @mythxengine/engine
      },
    },
    updateCharacter: {
      inputSchema: z.object({
        /* ... */
      }),
      execute: async (input) => {
        return updateCharacterState(input);
      },
    },
    // Interactive tools have no execute — they pause the loop
    showDialogue: {
      inputSchema: z.object({
        /* ... */
      }),
    },
  },
  stopWhen: stepCountIs(20), // Prevents runaway loops
});
```

**How the loop works:**

1. LLM generates text + tool calls
2. For tools with `execute`, AI SDK runs them automatically and feeds results back to the LLM
3. LLM sees tool results, generates next text + tool calls
4. Loop continues until: `stopWhen` condition met, LLM stops calling tools, or stream ends
5. For tools **without** `execute` (interactive), the stream pauses mid-loop and awaits `addToolOutput` from the client

The LLM in AI SDK's loop serves the same role as the LangGraph agent — it is the orchestrator. For MythxEngine's GM agent, this means the Claude model decides when to roll dice, update characters, advance clocks, etc., by calling the appropriate tools. The difference is that the orchestration is implicit (in the LLM's reasoning) rather than explicit (in a graph structure).

### Comparison: LangGraph graph vs AI SDK agent loop

| Aspect              | LangGraph (current)                    | AI SDK `stopWhen`                         |
| ------------------- | -------------------------------------- | ----------------------------------------- |
| Orchestration style | Explicit graph nodes and edges         | Implicit — LLM decides tool call sequence |
| State management    | Graph state object shared across nodes | Messages array + tool results             |
| Branching logic     | Conditional edges in Python graph      | LLM decides based on context              |
| Human-in-the-loop   | LangGraph interrupt mechanism          | Client-side tool + `addToolOutput`        |
| Debugging           | LangSmith trace visualizations         | `onStepFinish` callbacks, custom logging  |
| Deployment          | Separate Python service                | Inside Next.js API route                  |

For MythxEngine's use case (GM agent calling RPG tools), the AI SDK agent loop is sufficient. The GM's "decisions" are inherently LLM-driven, not deterministic graph traversals. Moving to AI SDK eliminates the external LangGraph deployment entirely.

### `onStepFinish` for observability

```typescript
const result = streamText({
  model,
  messages,
  tools,
  stopWhen: stepCountIs(20),
  onStepFinish: ({ stepType, toolCalls, toolResults, text }) => {
    // stepType: 'initial' | 'tool-result' | ...
    // Log to Langfuse, emit WebSocket events, etc.
    console.log(`Step: ${stepType}, tools called: ${toolCalls.length}`);
  },
  onFinish: ({ text, usage, finishReason }) => {
    // Persist final conversation state
    saveChatHistory(messages);
  },
});
```

---

## 7. Blocking Interactive Actions

This is the most critical migration concern. CopilotKit's `renderAndWaitForResponse` is a first-class primitive with clear semantics:

```typescript
// CopilotKit: agent literally suspends until respond() is called
useCopilotAction({
  name: 'showDialogue',
  renderAndWaitForResponse: ({ args, respond }) => {
    return <DialogueStage onSelectResponse={r => respond({ selectedResponse: r })} />;
  },
});
```

AI SDK achieves the same via **client-side tools** (no `execute` function) combined with `addToolOutput`:

### Server definition

```typescript
// No execute function = client-side tool
// The agent loop pauses at this tool call until the client calls addToolOutput
showDialogue: {
  description: 'Show NPC dialogue. Wait for player response before continuing.',
  inputSchema: z.object({
    npcId: z.string(),
    npcName: z.string(),
    portrait: z.string().optional(),
    text: z.string(),
    responses: z.array(z.string()),
  }),
  // No execute — client must call addToolOutput to unblock
},
```

### Client rendering

```tsx
case 'tool-showDialogue': {
  const callId = part.toolCallId;

  if (part.state === 'input-streaming') {
    return <div key={callId} className="animate-pulse">Loading dialogue...</div>;
  }

  if (part.state === 'input-available') {
    // Render interactive UI — player must respond
    return (
      <DialogueStage
        key={callId}
        content={part.input}  // Fully typed from inputSchema
        onSelectResponse={(response) => {
          // DO NOT await — would cause deadlock
          addToolOutput({
            tool: 'showDialogue',
            toolCallId: callId,
            output: { selectedResponse: response },
          });
        }}
      />
    );
  }

  if (part.state === 'output-available') {
    // Render as completed/historical record
    return (
      <div key={callId} className="text-sm opacity-60">
        Dialogue: {part.input.npcName} — "{part.output.selectedResponse}"
      </div>
    );
  }
  return null;
}
```

### Auto-continuation after player responds

```typescript
const { messages, sendMessage, addToolOutput } = useChat({
  transport: new DefaultChatTransport({ api: "/api/chat" }),

  // After all client-side tools have outputs,
  // automatically re-send messages so the server loop continues
  sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
});
```

`lastAssistantMessageIsCompleteWithToolCalls` checks that every tool part in the last assistant message has `state === 'output-available'`. Once the player provides `addToolOutput` for `showDialogue`, this fires and the agent loop resumes on the server.

### Mapping MythxEngine interactive actions to AI SDK client-side tools

| CopilotKit action                         | AI SDK equivalent                                                      | Notes                                         |
| ----------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------- |
| `showDialogue` (renderAndWaitForResponse) | Client-side tool, `addToolOutput({ output: { selectedResponse } })`    | Direct 1:1                                    |
| `showShop` (renderAndWaitForResponse)     | Client-side tool, `addToolOutput({ output: { action, itemId, ... } })` | 1:1, output carries buy/sell/leave            |
| `requestCombatAction`                     | Client-side tool, `addToolOutput({ output: { action } })`              | 1:1                                           |
| `requestPlayerAction`                     | Client-side tool, `addToolOutput({ output: { action } })`              | 1:1                                           |
| `requestConfirmation`                     | Client-side tool, `addToolOutput({ output: confirmed })`               | 1:1, or use server-side `needsApproval: true` |
| `requestSelection`                        | Client-side tool, `addToolOutput({ output: { selected } })`            | 1:1                                           |

### Server-side approval (alternative for `requestConfirmation`)

For simple yes/no confirmations, AI SDK has a dedicated pattern using `needsApproval`:

```typescript
// Server
dangerousAction: {
  inputSchema: z.object({ description: z.string() }),
  needsApproval: true,  // Part state becomes 'approval-requested'
  execute: async ({ description }) => { /* executes only after approval */ },
},
```

```tsx
// Client
case 'tool-dangerousAction':
  if (part.state === 'approval-requested') {
    return (
      <div key={part.approval.id}>
        <p>Confirm: {part.input.description}</p>
        <button onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: true })}>
          Confirm
        </button>
        <button onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: false })}>
          Cancel
        </button>
      </div>
    );
  }
```

Use `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses` instead.

---

## 8. Key Advantages over CopilotKit

### Full ownership of message rendering

CopilotKit's `<CopilotChat>` is a black box. Custom components are injected via `AssistantMessage`, `UserMessage`, `Input` slots — but the overall scroll container, message spacing, list rendering, and empty state are owned by CopilotKit. The GlyphKit theme required fighting against CopilotKit's CSS classes (`copilot-pixel-chat` override in `SoloView.tsx`).

With AI SDK, you write the list yourself. `<ScrollArea>`, `<MessageBubble>`, `<TypingIndicator>` — these are all already built in `GameChat.tsx`. The migration is largely extracting the `messages.parts` switch logic from hooks into that component.

### No GraphQL / runtime protocol overhead

CopilotKit communicates via a custom GraphQL-over-HTTP protocol (`@copilotkit/runtime-client-gql`). The `CopilotRuntime` on the server translates this to LangGraph's AG-UI protocol. AI SDK uses plain SSE (Server-Sent Events) over a POST request — `fetch()` + streaming `Response`.

### Direct tool result access

In CopilotKit, accessing a tool's typed results in UI code requires manually casting from `args: Record<string, unknown>`. In AI SDK, `part.input` is inferred from the Zod schema — `part.input.expression` on a `tool-showDiceRoll` part is typed as `string` without casting.

### No external agent service dependency

Currently MythxEngine requires a running LangGraph deployment (`LANGGRAPH_DEPLOYMENT_URL`). With AI SDK, the agent loop runs inside the Next.js API route. This simplifies the Tauri-bundled desktop app significantly — no need to also bundle/start a Python LangGraph server alongside the Node.js process.

### Middleware and provider flexibility

AI SDK's `wrapLanguageModel` allows adding logging, caching, RAG context injection, and guardrails as composable middleware. CopilotKit has no equivalent.

### React 19 / Next.js 15 native

AI SDK 6 was designed for React 19 and Next.js 15 App Router. CopilotKit has documented issues with React 19 strict mode, type changes between versions, and relies on CopilotKit-specific typings (`AssistantMessageProps`, `InputProps`) that can drift.

### Bundle size

CopilotKit pulls in `graphql`, `@copilotkit/runtime-client-gql`, and related dependencies. AI SDK is minimal: `ai` + `@ai-sdk/react` + one provider package. Smaller bundle, especially important for the Tauri desktop app.

---

## 9. Migration Considerations for MythxEngine

### What stays the same

- All game event display components (`DiceRollCard`, `TestOutcomeCard`, etc.) — these are pure React, unchanged
- All interactive form components (`DialogueStage`, `ShopStage`, `CombatActionForm`, etc.) — unchanged
- `GameChat.tsx` — already a controlled component with the right interface
- The RPG MCP tools package — unchanged
- WebSocket event bus for game state sync — unchanged
- `GameStateContext`, `EventBusContext` — unchanged

### What changes

| Component                          | Change required                                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- |
| `SoloView.tsx`                     | Replace `<CopilotChat>` with `<GameChat messages={...} />` wired to `useChat`                     |
| `use-rpg-agent.ts`                 | Replace `useAgent`, `useCoAgent`, `useCopilotReadable` with `useChat` from `@ai-sdk/react`        |
| `use-game-event-actions.tsx`       | Replace `useCopilotAction({ render })` with `message.parts` switch in `SoloView`                  |
| `use-game-interaction-actions.tsx` | Replace `useCopilotAction({ renderAndWaitForResponse })` with client-side tools + `addToolOutput` |
| `PixelAssistantMessage.tsx`        | Remove `message.generativeUI?.()` (CopilotKit-specific), pass `parts` directly                    |
| `PixelChatInput.tsx`               | Change `InputProps` import from CopilotKit to custom interface                                    |
| `/api/copilotkit/route.ts`         | Replace with `/api/chat/route.ts` using `streamText`                                              |
| `apps/web/package.json`            | Remove all `@copilotkit/*` packages, add `ai @ai-sdk/react @ai-sdk/anthropic`                     |

### The LangGraph decision

The biggest architectural decision is what to do with the LangGraph RPG agent.

**Option A: Keep LangGraph, write a custom transport**

Write a `ChatTransport` (implements `DefaultChatTransport` interface) that proxies messages to the LangGraph deployment. This preserves the Python agent code and LangSmith tracing. The UI migration is still clean.

```typescript
class LangGraphTransport extends DefaultChatTransport {
  async sendMessages(messages: UIMessage[]) {
    // POST to LangGraph, convert response to UI message stream
    // Must emit SSE data stream with x-vercel-ai-ui-message-stream: v1 header
  }
}

const { messages } = useChat({
  transport: new LangGraphTransport({ url: process.env.LANGGRAPH_DEPLOYMENT_URL }),
});
```

This is non-trivial — you'd need to bridge LangGraph's event format to AI SDK's SSE protocol.

**Option B: Port the RPG agent to AI SDK (recommended)**

Move the agent loop into the Next.js API route using `streamText` + `stopWhen`. The RPG MCP tools are already in `@mythxengine/tools` — they can be called directly as `execute` functions without running a separate MCP server. This:

- Eliminates the external LangGraph deployment
- Simplifies Tauri packaging (no Python/LangGraph)
- Gives full TypeScript type safety for all tool calls
- Keeps the agent logic co-located with the web server
- Reduces latency (no HTTP round-trip to LangGraph)

The RPG agent's "graph" logic (decide which tools to call) is inherently LLM-driven, not rule-based — so there's no complex graph to port. The system prompt drives behavior.

**Option C: Hybrid (migrate UI first, defer agent decision)**

Migrate the UI to AI SDK's `useChat` with a thin proxy API route that still delegates to LangGraph (similar to Option A, but using the existing CopilotKit route as a model). Gain UI ownership immediately, then decide the agent future separately.

---

## 10. MythxEngine-Specific Migration Map

### New `/api/chat/route.ts`

```typescript
import { streamText, convertToModelMessages, UIMessage, stepCountIs } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
// Import RPG tools directly from @mythxengine/tools
import { rollDice, rollTest, startCombat /* etc */ } from "@mythxengine/tools";

export async function POST(req: Request) {
  const {
    messages,
    sessionId,
    worldId,
  }: {
    messages: UIMessage[];
    sessionId: string;
    worldId: string;
  } = await req.json();

  const result = streamText({
    model: anthropic("claude-sonnet-4-6"),
    system: buildGMSystemPrompt(sessionId, worldId),
    messages: await convertToModelMessages(messages),

    tools: {
      // === Display Tools (server-side execute, client-side render) ===
      showDiceRoll: {
        description: "Display a dice roll result card",
        inputSchema: z.object({
          expression: z.string(),
          rolls: z.array(z.number()),
          total: z.number(),
          critical: z.enum(["success", "failure"]).optional(),
        }),
        execute: async (input) => ({ ...input, displayed: true }),
      },
      showTestOutcome: { /* ... */ execute: async (input) => input },
      showAttackResult: { /* ... */ execute: async (input) => input },
      showCharacterUpdate: { /* ... */ execute: async (input) => input },
      showStressChange: { /* ... */ execute: async (input) => input },
      showClockTick: { /* ... */ execute: async (input) => input },
      showRestResult: { /* ... */ execute: async (input) => input },
      showInventoryChange: { /* ... */ execute: async (input) => input },
      showSceneImage: { /* ... */ execute: async (input) => input },
      showPortrait: { /* ... */ execute: async (input) => input },
      showItemArt: { /* ... */ execute: async (input) => input },

      // === Game Mechanic Tools (server-side execute, no render) ===
      rollDice: {
        description: "Roll dice and return result",
        inputSchema: z.object({ expression: z.string(), sessionId: z.string().optional() }),
        execute: async ({ expression, sessionId: sid }) =>
          rollDice({ expression, sessionId: sid ?? sessionId }, toolCtx),
      },

      // === Interactive Tools (no execute, client-side blocking) ===
      showDialogue: {
        description: "Show NPC dialogue. Do not continue until player responds.",
        inputSchema: z.object({
          npcName: z.string(),
          text: z.string(),
          responses: z.array(z.string()),
          portrait: z.string().optional(),
        }),
        // No execute — blocks until addToolOutput called client-side
      },
      showShop: {
        description: "Open shop interface. Do not continue until player leaves.",
        inputSchema: z.object({
          /* ShopContent fields */
        }),
        // No execute
      },
      requestCombatAction: {
        description: "Ask player to choose combat action.",
        inputSchema: z.object({ prompt: z.string(), actions: z.array(z.string()).optional() }),
        // No execute
      },
      requestConfirmation: {
        description: "Ask yes/no question. Do not continue until player answers.",
        inputSchema: z.object({ prompt: z.string() }),
        // No execute
      },
    },

    stopWhen: stepCountIs(20),

    onStepFinish: ({ toolCalls, toolResults }) => {
      // Emit WebSocket events for game log feed
      for (const call of toolCalls) {
        emitGameEvent(sessionId, call);
      }
    },
  });

  return result.toUIMessageStreamResponse({
    sendUsage: false,
    onFinish: async ({ messages: finalMessages }) => {
      // Persist conversation to Payload CMS
      await saveChatHistory(sessionId, finalMessages);
    },
  });
}
```

### New `use-rpg-chat.ts` hook

```typescript
"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import { useCallback } from "react";

export function useRpgChat(sessionId: string, worldId: string) {
  const { messages, sendMessage, status, stop, addToolOutput } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { sessionId, worldId }, // Sent with every request
    }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,

    async onToolCall({ toolCall }) {
      // Handle any auto-executable client-side tools here
      if (toolCall.dynamic) return;
      // e.g., if you had a 'getClientTime' tool:
      // addToolOutput({ tool: 'getClientTime', toolCallId: toolCall.toolCallId, output: Date.now() })
    },
  });

  const handleSend = useCallback(
    (text: string) => {
      sendMessage({ text });
    },
    [sendMessage]
  );

  return {
    messages,
    status,
    isLoading: status === "submitted" || status === "streaming",
    send: handleSend,
    stop,
    addToolOutput,
  };
}
```

### Updated `SoloView.tsx` (chat section)

Replace `<CopilotChat>` with `<GameChatWithTools>`:

```tsx
// New component: components/chat/GameChatWithTools.tsx
"use client";
import { useRpgChat } from "@/hooks/use-rpg-chat";
import { GameChat } from "./GameChat";
import { DiceRollCard } from "@/components/game-events/DiceRollCard";
import { DialogueStage } from "@/components/stage/DialogueStage";
// ... all display + interactive components

export function GameChatWithTools({ sessionId, worldId }: { sessionId: string; worldId: string }) {
  const { messages, status, send, stop, addToolOutput } = useRpgChat(sessionId, worldId);

  // Transform AI SDK messages into GameChat's ChatMessage format
  const chatMessages = messages.flatMap((msg) => {
    if (msg.role === "user") {
      return [{ id: msg.id, role: "user" as const, content: getTextContent(msg) }];
    }

    // Assistant: one ChatMessage per text part, plus inline elements for tool parts
    const result = [];
    let textContent = "";
    const inlineElements = [];

    for (const part of msg.parts) {
      if (part.type === "text") {
        textContent += part.text;
      } else if (part.type.startsWith("tool-")) {
        const element = renderToolPart(part, addToolOutput);
        if (element) inlineElements.push(element);
      }
    }

    if (textContent || inlineElements.length > 0) {
      result.push({
        id: msg.id,
        role: "assistant" as const,
        content: textContent,
        inlineElement: inlineElements.length > 0 ? <>{inlineElements}</> : undefined,
      });
    }

    return result;
  });

  const isInputBlocked = messages.some((msg) =>
    msg.parts.some(
      (p) =>
        p.type.startsWith("tool-show") && p.state === "input-available" && isInteractiveTool(p.type)
    )
  );

  return (
    <GameChat
      messages={chatMessages}
      onSend={send}
      isLoading={status === "streaming" || status === "submitted"}
      inputDisabled={isInputBlocked}
      title="Adventure"
    />
  );
}

function renderToolPart(part: ToolPart, addToolOutput: AddToolOutputFn): React.ReactNode {
  switch (part.type) {
    case "tool-showDiceRoll":
      if (part.state === "output-available") return <DiceRollCard {...part.input} />;
      return null;

    case "tool-showDialogue":
      if (part.state === "input-available") {
        return (
          <DialogueStage
            content={part.input}
            onSelectResponse={(r) =>
              addToolOutput({
                tool: "showDialogue",
                toolCallId: part.toolCallId,
                output: { selectedResponse: r },
              })
            }
          />
        );
      }
      if (part.state === "output-available") {
        return (
          <div className="text-xs opacity-50">
            Dialogue complete: {part.output.selectedResponse}
          </div>
        );
      }
      return null;

    // ... all other tools
    default:
      return null;
  }
}
```

---

## 11. Gotchas and Caveats

### `addToolOutput` must not be awaited

Calling `await addToolOutput(...)` inside an `onClick` handler causes a deadlock because `addToolOutput` resolves only after the next stream completes. Call it without await.

### `sendAutomaticallyWhen` is essential for interactive tools

Without `sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls`, you must manually call `sendMessage` after `addToolOutput` to resume the agent loop. Always set this.

### Tool part key stability

When mapping over `message.parts`, use `part.toolCallId` (not array index `i`) as the React key for tool parts, to avoid remounting interactive UI components during re-renders.

### TypeScript and Zod performance

AI SDK 5+ has documented TypeScript performance issues with complex Zod schemas. If you have many tools with nested schemas, builds can slow significantly. Mitigate by simplifying schemas or using `z.object({}).passthrough()` where typing is less critical.

### Message history grows with tool results

Every tool call + result is stored in the `messages` array sent to the server on each turn. With many tools per turn and long sessions, the context window fills quickly. Mitigation: use `setMessages` to periodically summarize or trim old messages, or implement server-side message summarization via a separate LLM call.

### The `x-vercel-ai-ui-message-stream: v1` header

If you're writing a custom transport or proxy to an external agent, this header **must** be present on the response or `useChat` won't parse it as a UI message stream.

### `validateUIMessages` when loading persisted messages

When loading persisted chat history (from database/Payload) into `initialMessages`, call `validateUIMessages` first. Raw stored messages can have tool parts in states that no longer make sense (e.g., `input-available` for interactive tools never completed). Validation normalizes these.

### React 19 no issues found

No documented React 19 or Next.js 15 specific issues with AI SDK 6. The `use client` + `useChat` pattern works as expected. Server actions with AI SDK (`@ai-sdk/rsc`) are separate from the `useChat` approach and have distinct considerations — but `useChat` + API routes (the approach above) has no RSC complications.

### `ai` vs `@ai-sdk/react` versions must be in sync

The `ai` package and `@ai-sdk/react` package use synchronized versioning. `ai@6.x` requires `@ai-sdk/react@3.x`. They must be installed as a pair; mixing major versions causes type errors.

---

## 12. Recommendation

**Migrate to Vercel AI SDK.** The migration is well-scoped and high-value.

**Recommended approach**: Option B (port agent to AI SDK), executed in phases:

**Phase 1 — UI layer (no agent change)**

- Add `ai`, `@ai-sdk/react`, `@ai-sdk/anthropic` to `apps/web/package.json`
- Create `/api/chat/route.ts` with a thin proxy that calls LangGraph (replicating current CopilotKit behavior but over AI SDK's stream protocol)
- Replace `<CopilotChat>` in `SoloView.tsx` with `<GameChatWithTools>` using `useChat`
- Remove `use-game-event-actions.tsx`, `use-game-interaction-actions.tsx` (hooks become inline rendering logic)
- Remove `PixelAssistantMessage.tsx`/`PixelChatInput.tsx` CopilotKit imports
- Deliverable: visually identical UI, no CopilotKit on the frontend

**Phase 2 — Agent migration**

- Define all 116 RPG tools in the AI SDK `streamText` tools object, wiring to `@mythxengine/tools`
- Port the GM system prompt from the LangGraph agent
- Replace the proxy with a full `streamText` agent loop
- Test: all game mechanics work through the AI SDK agent
- Deliverable: no external LangGraph dependency

**Phase 3 — Cleanup**

- Remove all `@copilotkit/*` packages
- Remove `@ag-ui/*` packages
- Simplify `/api/copilotkit/` route (delete it)
- Update Tauri bundling (no more Python/LangGraph service)
- Deliverable: significantly reduced dependencies, simpler architecture

**Effort estimate**: Phase 1 is roughly 2-3 days of focused work. Phase 2 is the bulk — 1-2 weeks depending on how many of the 116 MCP tools need to be re-adapted. Phase 3 is cleanup (1 day).

The end state: a pure Next.js + AI SDK stack with no external agent service, full TypeScript type safety on all tool calls, and complete ownership of the chat UI.
