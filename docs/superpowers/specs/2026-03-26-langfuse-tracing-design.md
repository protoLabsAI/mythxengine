# Langfuse LLM Tracing

## Problem

12 LLM call sites across the codebase with zero tracing. When world gen fails (e.g., monster generation returns 0 results), we can't diagnose why — no input/output capture, no latency, no error details. Console logs vanish on restart.

## Solution

Add Langfuse tracing to all LLM call sites. Two integration patterns:

1. **Vercel AI SDK calls** (8 sites): Use `experimental_telemetry` + `langfuse-vercel` OpenTelemetry exporter
2. **LangChain calls** (4 sites in world-gen-nodes): Use Langfuse client directly to create traces/generations

## Architecture

### Vercel AI SDK Integration (streamText, generateText, generateObject)

Install `langfuse-vercel` in the web app. It provides a `LangfuseExporter` that plugs into the AI SDK's OpenTelemetry-based telemetry.

**Setup:** Create `apps/web/src/lib/langfuse.ts`:

```typescript
import { Langfuse } from "langfuse";
import { LangfuseExporter } from "langfuse-vercel";

let client: Langfuse | null = null;
let exporter: LangfuseExporter | null = null;

export function getLangfuseClient(): Langfuse | null {
  if (client) return client;
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) return null;
  client = new Langfuse({ publicKey, secretKey });
  return client;
}

export function getLangfuseExporter(): LangfuseExporter | null {
  if (exporter) return exporter;
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY;
  const secretKey = process.env.LANGFUSE_SECRET_KEY;
  if (!publicKey || !secretKey) return null;
  exporter = new LangfuseExporter({ publicKey, secretKey });
  return exporter;
}
```

**Usage in routes:** Add `experimental_telemetry` to every `streamText`/`generateText`/`generateObject` call:

```typescript
import { getLangfuseExporter } from "@/lib/langfuse";

const result = streamText({
  model,
  system: systemPrompt,
  messages: modelMessages,
  tools,
  experimental_telemetry: {
    isEnabled: true,
    functionId: "chat-gameplay",
    metadata: { sessionId, phase, worldPackId },
  },
});
```

The `LangfuseExporter` is registered as a global OpenTelemetry span processor. The `experimental_telemetry` option on each call tags the trace with metadata.

### LangChain Integration (model.invoke in world-gen-nodes)

For the 4 LangChain call sites in world gen, wrap with Langfuse trace/generation manually since they don't use the AI SDK:

```typescript
const langfuse = getLangfuseClient();
const trace = langfuse?.trace({
  name: "world-gen:monsters",
  metadata: { packId, tier, count },
});

const generation = trace?.generation({
  name: "generate-monsters",
  model: "world-generator",
  input: fullPrompt,
});

const response = await model.invoke([...]);
generation?.end({ output: content });
```

### Graceful Degradation

If `LANGFUSE_PUBLIC_KEY` / `LANGFUSE_SECRET_KEY` are not set:

- `getLangfuseClient()` returns null
- `getLangfuseExporter()` returns null
- All tracing code no-ops via optional chaining
- App works identically, just without tracing

### What Gets Traced

| Call Site                        | Function       | Telemetry ID           | Metadata                      |
| -------------------------------- | -------------- | ---------------------- | ----------------------------- |
| /api/chat                        | streamText     | `chat-gameplay`        | sessionId, phase, worldPackId |
| /api/plain-chat                  | streamText     | `chat-plain`           | —                             |
| /api/chat/world-gen              | streamText     | `chat-worldgen`        | worldPackId                   |
| /api/narrative                   | generateText   | `narrative`            | sessionId, triggeredBy        |
| /api/worlds/.../name-suggestions | generateObject | `name-suggestions`     | worldId, archetypeId          |
| /lib/act-summary.ts              | generateText   | `act-summary`          | sessionId, actNumber          |
| game-loop/narrator.ts            | generateText   | `narrator`             | sessionId                     |
| game-loop/auto-mode.ts           | generateObject | `auto-mode`            | sessionId                     |
| world-gen-nodes (seed)           | model.invoke   | `world-gen:seed`       | packId, tier                  |
| world-gen-nodes (archetypes)     | model.invoke   | `world-gen:archetypes` | packId, tier, count           |
| world-gen-nodes (monsters)       | model.invoke   | `world-gen:monsters`   | packId, tier, count           |
| world-gen-nodes (items+)         | model.invoke   | `world-gen:[type]`     | packId, tier, count           |

## Dependencies

- New: `langfuse-vercel` in apps/web
- Existing: `langfuse` in packages/prompts (already installed)
- New: `langfuse` in packages/agents (for world gen tracing)
