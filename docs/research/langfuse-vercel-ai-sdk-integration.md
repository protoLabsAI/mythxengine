# Langfuse Tracing Integration Research

**Date:** 2026-03-26
**Scope:** Vercel AI SDK v6, LangChain/LangGraph, Next.js API routes
**Package versions researched:** `@langfuse/otel@5.0.1`, `@langfuse/tracing@5.0.1`, `@langfuse/langchain@5.0.1`, `langfuse@3.38.6`

---

## Executive Summary

Langfuse published a major v5 package family in March 2026 that replaces the monolithic `langfuse` npm package with scoped packages built on OpenTelemetry. The Vercel AI SDK integration is now purely OTel-based — there is no `@langfuse/vercel-ai` package. The `langfuse` v3 package (currently used in `@rpg-mcp/prompts`) still works for prompt management but its tracing API (`trace()`, `generation()`) is the legacy approach. The new OTel-based path is recommended for all new tracing.

---

## 1. Package Landscape (v5, March 2026)

| Package               | Version | Purpose                                                          |
| --------------------- | ------- | ---------------------------------------------------------------- |
| `@langfuse/otel`      | 5.0.1   | `LangfuseSpanProcessor` — the OTel span exporter                 |
| `@langfuse/tracing`   | 5.0.1   | `observe()`, `propagateAttributes()`, `startActiveObservation()` |
| `@langfuse/langchain` | 5.0.1   | `CallbackHandler` for LangChain/LangGraph                        |
| `@langfuse/core`      | 5.0.1   | Shared internals (do not import directly)                        |
| `@langfuse/client`    | 5.0.1   | Low-level API client (scoring, fetching prompts)                 |
| `langfuse`            | 3.38.6  | Legacy package — still works, used in `@rpg-mcp/prompts`         |

Key structural note: `@langfuse/langchain` v5 depends on `@langfuse/tracing` v5. This means a `CallbackHandler` invocation created inside an `observe()` or `propagateAttributes()` context automatically inherits that context's session/user attributes. The two systems share OTel context propagation.

---

## 2. Vercel AI SDK v6 Integration

### How it works

The Vercel AI SDK (`ai` v6) has built-in OTel support via `experimental_telemetry`. When enabled, each `streamText`, `generateText`, or `generateObject` call emits OTel spans. `LangfuseSpanProcessor` intercepts those spans and forwards them to Langfuse. There is no Langfuse-specific SDK wrapper for AI SDK calls — it is entirely OTel plumbing.

### Required packages

```bash
pnpm add @langfuse/otel @langfuse/tracing @opentelemetry/sdk-trace-node
```

Peer deps for `@langfuse/otel`:

- `@opentelemetry/api ^1.9.0`
- `@opentelemetry/core ^2.0.1`
- `@opentelemetry/exporter-trace-otlp-http >=0.202.0 <1.0.0`
- `@opentelemetry/sdk-trace-base ^2.0.1`

### instrumentation.ts (Next.js project root)

```typescript
// instrumentation.ts  — project root, loaded by Next.js before app code
import { LangfuseSpanProcessor, ShouldExportSpan } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

// Filter out Next.js framework spans — you only want your AI calls
const shouldExportSpan: ShouldExportSpan = (span) => {
  return span.otelSpan.instrumentationScope.name !== "next.js";
};

export const langfuseSpanProcessor = new LangfuseSpanProcessor({
  shouldExportSpan,
  // credentials from env: LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, LANGFUSE_BASE_URL
});

const tracerProvider = new NodeTracerProvider({
  spanProcessors: [langfuseSpanProcessor],
});

tracerProvider.register();
```

**Critical:** Use `NodeTracerProvider` directly, NOT `@vercel/otel`. Vercel's own OTel package does not yet support OTel JS SDK v2, which Langfuse v5 requires.

**Critical:** Do not initialize this more than once per process. In Next.js this file is loaded exactly once per worker.

### Enabling tracing on AI SDK calls

```typescript
import { streamText, generateText, generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";

// streamText
const result = streamText({
  model: anthropic("claude-sonnet-4-5"),
  messages,
  experimental_telemetry: { isEnabled: true },
});

// generateText
const { text } = await generateText({
  model: anthropic("claude-opus-4-5"),
  prompt: "...",
  experimental_telemetry: { isEnabled: true },
});

// generateObject
const { object } = await generateObject({
  model: anthropic("claude-sonnet-4-5"),
  schema: mySchema,
  prompt: "...",
  experimental_telemetry: { isEnabled: true },
});
```

`experimental_telemetry` also accepts `recordInputs: false` and `recordOutputs: false` to suppress sensitive content.

### Full Next.js API route pattern (chat endpoint)

```typescript
// apps/web/src/app/api/chat/route.ts
import { streamText } from "ai";
import { after } from "next/server";
import { anthropic } from "@ai-sdk/anthropic";
import { observe, propagateAttributes, setActiveTraceIO } from "@langfuse/tracing";
import { langfuseSpanProcessor } from "@/instrumentation";

async function handler(req: Request) {
  const { messages, sessionId, userId } = await req.json();

  const lastUserMessage = messages.findLast(
    (m: { role: string; content: string }) => m.role === "user"
  )?.content;

  // Manually set trace-level IO (required workaround — see Known Issues below)
  setActiveTraceIO({ input: lastUserMessage });

  await propagateAttributes(
    {
      traceName: "game-chat",
      sessionId, // groups by game session in Langfuse
      userId,
    },
    async () => {
      const result = streamText({
        model: anthropic("claude-sonnet-4-5"),
        messages,
        experimental_telemetry: { isEnabled: true },
        onFinish: async (result) => {
          // Manually capture output — required due to known v6+v5 issue
          setActiveTraceIO({ output: result.text });
        },
      });

      // Force flush AFTER streaming completes, before serverless termination
      after(async () => {
        await langfuseSpanProcessor.forceFlush();
      });

      return result.toUIMessageStreamResponse();
    }
  );
}

// Wrap the entire route handler in observe() for a clean root span
export const POST = observe(handler, {
  name: "chat-route",
  endOnExit: false, // false = keep span open for streaming
});
```

### Known Issue: Empty trace-level IO with AI SDK v6 + Langfuse v5

When using AI SDK v6 with Langfuse v5, the Traces list view shows "this trace did not receive an input or output" even though individual Observation cards show the correct data. This is expected behavior as of v5 — Langfuse's backend logic for auto-promoting observation IO to trace level relies on attribute formats that AI SDK v6 doesn't emit in the expected structure.

**Workaround:** Always call `setActiveTraceIO()` explicitly:

- Before the AI call to set `input`
- In `onFinish()` / after the call to set `output`

This is shown in the route pattern above.

---

## 3. LangChain + LangGraph Integration

### Required packages

```bash
pnpm add @langfuse/langchain
# @langfuse/tracing is pulled in automatically as a dep
```

Peer deps: `@langchain/core >=0.3.8`, `@opentelemetry/api ^1.9.0`

### Basic CallbackHandler usage

```typescript
import { CallbackHandler } from "@langfuse/langchain";

const langfuseHandler = new CallbackHandler({
  sessionId: "game-session-abc123",
  userId: "player-uuid",
  tags: ["world-gen", "production"],
});

// LangChain
const result = await chain.invoke(
  { input: "Generate a dungeon" },
  { callbacks: [langfuseHandler] }
);

// LangGraph — identical pattern
const result = await compiledGraph.invoke(
  { messages: [{ role: "user", content: "..." }] },
  { callbacks: [langfuseHandler] }
);
```

There is no LangGraph-specific setup. The callback mechanism is the same. Every node invocation, LLM call, and tool call within the graph becomes a nested observation on the same trace.

### Dynamic trace attributes via metadata

When you want to set attributes at invoke time rather than at handler construction time:

```typescript
const langfuseHandler = new CallbackHandler();

await graph.invoke(
  { messages },
  {
    callbacks: [langfuseHandler],
    runName: "world-generation",
    tags: ["world-gen"],
    metadata: {
      langfuseUserId: "player-uuid",
      langfuseSessionId: "game-session-abc123",
    },
  }
);
```

### Nesting inside an existing trace span

When a LangGraph call happens within a larger request context and you want it to appear as a child of the parent trace (not a separate top-level trace):

```typescript
import { Langfuse } from "@langfuse/langchain"; // re-exported from legacy client
import { CallbackHandler } from "@langfuse/langchain";
import { startActiveObservation } from "@langfuse/tracing";

// Option A: Use the root OTel context — works because @langfuse/langchain v5
// depends on @langfuse/tracing, so CallbackHandler inherits OTel context.
// Any CallbackHandler created inside an observe() or propagateAttributes()
// block automatically becomes a child of that span.
await observe(
  async () => {
    const handler = new CallbackHandler({ sessionId });
    await worldGenGraph.invoke(state, { callbacks: [handler] });
  },
  { name: "full-world-gen-request" }
)();

// Option B: Pass an explicit root trace from the legacy Langfuse client
const langfuse = new Langfuse();
const trace = langfuse.trace({ name: "world-gen", sessionId });
const handler = new CallbackHandler({ root: trace });
await worldGenGraph.invoke(state, { callbacks: [handler] });
await langfuse.flushAsync();
```

Option A is preferred when using the new v5 OTel stack end-to-end. Option B is available if you need the legacy client API (e.g. when using `langfuse.score()` alongside).

### Flush for serverless

```typescript
// Always flush in serverless — the handler batches events
await langfuseHandler.flushAsync();
await langfuseHandler.shutdownAsync(); // call at process exit only
```

For background processing (Lambda, Cloud Functions), also set:

```typescript
process.env.LANGCHAIN_CALLBACKS_BACKGROUND = "false";
```

This forces LangChain callback calls to be awaited rather than fired-and-forgotten.

---

## 4. Langfuse Client Patterns

### Singleton vs per-request

**Recommendation: module-level singleton for the OTel processor, per-request for CallbackHandler.**

```typescript
// lib/observability.ts — module singleton (initialized once)
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

let initialized = false;

export function initLangfuseOtel() {
  if (initialized) return;
  initialized = true;

  const processor = new LangfuseSpanProcessor();
  const provider = new NodeTracerProvider({ spanProcessors: [processor] });
  provider.register();
  return processor;
}
```

The `CallbackHandler` is lightweight and should be created per-request (it tracks state per invocation).

### Manual traces / generations (legacy API, still works)

The `langfuse` v3 package continues to work and is already used in `@rpg-mcp/prompts`. Pattern for when you need fine-grained control outside of LangChain:

```typescript
import { Langfuse } from "langfuse";

const langfuse = new Langfuse(); // reads env vars automatically

const trace = langfuse.trace({
  name: "manual-operation",
  sessionId: "game-session-abc123",
  userId: "player-uuid",
  metadata: { worldId: "world-xyz" },
});

const generation = trace.generation({
  name: "llm-call",
  model: "claude-sonnet-4-5",
  input: messages,
});

// ... call LLM ...

generation.end({
  output: response.content,
  usage: { input: tokensIn, output: tokensOut },
});

trace.update({ output: finalResult });
await langfuse.flushAsync();
```

### Session-based grouping

Both approaches support `sessionId`. In the OTel approach use `propagateAttributes`:

```typescript
await propagateAttributes({ sessionId: "game-session-abc123", userId: "player-uuid" }, async () => {
  // all observations created here (AI SDK calls, LangGraph calls)
  // automatically inherit this sessionId
});
```

In the legacy client, pass `sessionId` to `trace()` or `CallbackHandler` constructor.

---

## 5. Next.js API Route Patterns

### Where to initialize

Put OTel initialization in `instrumentation.ts` at the project root. Next.js loads this file before any route handlers. Never call `NodeTracerProvider.register()` inside a route handler — it would re-register the provider on every request.

```
apps/web/
├── instrumentation.ts      ← initialize once here
├── src/
│   └── app/
│       └── api/
│           └── chat/
│               └── route.ts   ← import langfuseSpanProcessor from instrumentation
```

### Handling async flush in serverless

Next.js API routes may terminate before async background batching completes. Use `after()` from `next/server` to schedule work after the response is sent:

```typescript
import { after } from "next/server";
import { langfuseSpanProcessor } from "@/instrumentation";

export async function POST(req: Request) {
  // ... handle request and send response ...

  after(async () => {
    await langfuseSpanProcessor.forceFlush();
  });

  return response;
}
```

`after()` is available in Next.js 15+. For older versions, use `waitUntil()` from the Vercel runtime or simply `await langfuseSpanProcessor.forceFlush()` before returning (blocks the response but ensures delivery).

For LangChain handlers, add flush in a `finally` block:

```typescript
const handler = new CallbackHandler({ sessionId });
try {
  const result = await graph.invoke(state, { callbacks: [handler] });
  after(async () => handler.flushAsync());
  return Response.json(result);
} catch (error) {
  await handler.flushAsync(); // must flush synchronously on error
  throw error;
}
```

### Error handling — what if Langfuse is down

Langfuse's SDK uses async batching with internal retry logic. If Langfuse is unreachable:

- OTel spans are queued in memory and retried
- `forceFlush()` will eventually time out (configurable, default ~30s)
- The `shouldExportSpan` filter prevents the SDK from impacting request latency for non-critical spans

For a resilient production setup, wrap `forceFlush()` in a timeout:

```typescript
after(async () => {
  try {
    await Promise.race([
      langfuseSpanProcessor.forceFlush(),
      new Promise<void>((resolve) => setTimeout(resolve, 5000)), // 5s max
    ]);
  } catch {
    // Langfuse outage — ignore, don't crash the app
  }
});
```

---

## 6. Relevance to This Codebase

### Current state

- `@rpg-mcp/prompts` uses `langfuse@3.38.6` with the legacy `Langfuse` class for prompt fetching and manual trace creation. This is fine and does not need migration.
- No current packages use `@langfuse/tracing`, `@langfuse/otel`, or `@langfuse/langchain`.
- `apps/agent` uses `@langchain/anthropic` + `@langchain/langgraph` but has zero tracing.
- `apps/web` uses `ai@6.x` + `@ai-sdk/anthropic@3.x` but has zero tracing.

### Recommended integration points

**Priority 1 — World generation agent** (`apps/agent`): The `@langfuse/langchain` `CallbackHandler` pattern is the lowest-friction path. Add it to the world gen graph invocation with `sessionId` set to the RPG session ID. This traces every LangGraph node, every LLM call, and every tool invocation automatically.

**Priority 2 — Web chat routes** (`apps/web/src/app/api/`): Add `instrumentation.ts` with `LangfuseSpanProcessor`, then add `experimental_telemetry: { isEnabled: true }` to `streamText` calls. Use `propagateAttributes` with the game `sessionId` to group traces by session.

**Priority 3 — Prompt management** (`@rpg-mcp/prompts`): The existing `executeTrackedPrompt` uses `langfuse@3.38.6` for prompt linking. To unify with the new OTel stack, the `generation` observation could eventually be replaced by an `observe()` wrapper, but this is low priority — it works today.

### Migration consideration: langfuse v3 vs v5 packages

The `langfuse@3.x` singleton pattern in `langfuse-executor.ts` continues to work. However, it creates traces that are **separate** from any OTel context. If you want world gen prompt calls and LangGraph node calls to appear under the **same parent trace**, you need either:

1. Pass a `root` trace object into `CallbackHandler` (Option B above), or
2. Use the new `@langfuse/langchain` v5 inside a `startActiveObservation()` context (Option A above), where OTel context bridges the two.

---

## 7. Installation Checklist

For full integration (both AI SDK and LangChain paths):

```bash
# In apps/web
pnpm add @langfuse/otel @langfuse/tracing @opentelemetry/sdk-trace-node

# In apps/agent (world gen)
pnpm add @langfuse/langchain

# OTel peer deps (likely already present if using any OTel tooling)
pnpm add @opentelemetry/api @opentelemetry/core @opentelemetry/sdk-trace-base
```

Environment variables (already partially present per `@rpg-mcp/prompts`):

```
LANGFUSE_PUBLIC_KEY=pk-lf-...
LANGFUSE_SECRET_KEY=sk-lf-...
LANGFUSE_BASE_URL=https://cloud.langfuse.com
```

---

## Sources

- [Langfuse Vercel AI SDK Integration Guide](https://langfuse.com/integrations/frameworks/vercel-ai-sdk)
- [Vercel AI SDK Official Langfuse Observability Docs](https://ai-sdk.dev/providers/observability/langfuse)
- [Langfuse LangChain/LangGraph Integration Guide](https://langfuse.com/integrations/frameworks/langchain)
- [Langfuse TypeScript SDK Instrumentation](https://langfuse.com/docs/observability/sdk/typescript/instrumentation)
- [Langfuse Sessions — propagateAttributes](https://langfuse.com/docs/observability/features/sessions)
- [GitHub Issue: AI SDK v6 + Langfuse v5 empty trace IO](https://github.com/langfuse/langfuse/issues/12643)
- npm: `@langfuse/otel@5.0.1`, `@langfuse/tracing@5.0.1`, `@langfuse/langchain@5.0.1`
