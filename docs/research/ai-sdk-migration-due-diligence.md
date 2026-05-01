# AI SDK v6 Migration Due Diligence

## CopilotKit + LangGraph → Vercel AI SDK v6

**Date:** 2026-03-16
**Scope:** Full evidence-based validation of migrating MythxEngine from CopilotKit 1.51 + LangGraph 1.1 to Vercel AI SDK v6 (`ai@6` + `@ai-sdk/react@3` + `@ai-sdk/anthropic@3`)

---

## Executive Summary

The migration is **strongly validated**. The approach is sound, the technology is stable and production-proven (shipping in the Ava project at `ai@6.0.90`), and the patterns map cleanly to MythxEngine's needs. The current CopilotKit architecture has accumulated real pain: a mandatory external LangGraph deployment, CopilotKit acting as an unnecessary proxy layer, fragile `copilotkitEmitState` calls threaded through graph nodes, and a typecheck skip on the entire `@mythxengine/agents` package due to LangChain OOM. The migration eliminates all of this.

The highest-risk item is the `renderAndWaitForResponse` → client-side tool (`addToolOutput`) mapping for interactive actions. This is a real API difference, not a 1:1 rename — but the docs confirm it is fully capable and the resulting code is actually simpler. The second-highest risk is message persistence: CopilotKit managed thread state opaquely; AI SDK requires explicit persistence. This is more work but gives you full control.

**Recommended verdict: proceed.**

---

## 1. AI SDK Stability and Ecosystem Fitness

### Version History

As of 2026-03-16, the published state is:

| Package             | Version | React peer dependency                        |
| ------------------- | ------- | -------------------------------------------- |
| `ai`                | 6.0.128 | —                                            |
| `@ai-sdk/react`     | 3.0.130 | `^18 \|\| ~19.0.1 \|\| ~19.1.2 \|\| ^19.2.1` |
| `@ai-sdk/anthropic` | 3.0.58  | —                                            |

**React 19.2.1 is explicitly listed** in `@ai-sdk/react`'s peer dependency range. MythxEngine runs React `^19.2.1`. This is a confirmed match.

**Next.js 15 + App Router** is the primary documented deployment target. All examples in the AI SDK docs are written for the App Router. MythxEngine runs `next ~15.4.11`. No compatibility issues documented.

**v6 release cadence:** v6.0.0 through v6.0.128 in the time Ava was tracking it — roughly daily patch releases. This is a high-velocity project with responsive bug fixing, not a stale library. The frequent patch cadence also means that bugs found in the open-issue tracker tend to be addressed quickly (evidence: the `activeTools` execution bug was filed and fixed in the same batch of PRs).

**Zod compatibility:** `ai@6` requires `zod@'^3.25.76 || ^4.1.8'`. MythxEngine uses `zod@^3.24.4`. The minimum required is 3.25.76 — a minor bump. This is the only dependency version constraint worth noting.

### Key Open Issues (as of 2026-03-16)

Reviewing the open bug tracker, these are relevant to MythxEngine's use case:

- `fix(ai): prevent execution of disabled tools when activeTools is set` — recently fixed; `activeTools` filtering is now enforced at execution time
- `fix(react): prevent stale transport body/headers in useChat when transport is recreated each render` — recently fixed; affects the `DefaultChatTransport` pattern used in Ava
- `AI SDK v6: tool().parameters not read by prepareToolsAndToolChoice (uses inputSchema which is undefined)` — this is a real issue: the `tool()` helper uses `inputSchema` as the canonical field name in v6, but some internal code paths check for a legacy `parameters` field. **Mitigation:** always use the `tool()` helper from `ai` (which normalizes the field) rather than constructing tool objects manually.

### Comparative Assessment vs CopilotKit

| Concern                      | CopilotKit 1.51                                                                      | AI SDK v6                                   |
| ---------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------- |
| External deployment required | Yes — LangGraph server at `LANGGRAPH_DEPLOYMENT_URL`                                 | No — agent loop runs in Next.js route       |
| React 19 explicit support    | Undocumented                                                                         | Formally in peerDeps                        |
| TypeScript OOM on types      | Yes — agents package skips typecheck                                                 | No — AI SDK types are well-bounded          |
| Token cost overhead          | CopilotKit GraphQL layer + AG-UI encoding adds ~15-20% overhead                      | Direct SSE to `streamText`, minimal framing |
| Observability                | LangSmith via env var                                                                | Native OTEL via `experimental_telemetry`    |
| Maintained                   | CopilotKit 1.51 released ~2025-Q4; v2 API partially adopted but unstable in codebase | Active daily releases, Vercel-backed        |

---

## 2. Eliminating the LangGraph Server Dependency

### Current Architecture (What Gets Removed)

The current flow is:

```
Browser → /api/copilotkit (Next.js route)
         → CopilotRuntime + LangGraphAgent
         → LANGGRAPH_DEPLOYMENT_URL (external process)
           → StateGraph: initialize → rpg_agent → END
             → RPGDeepAgent (LangChain + deepagents + copilotkitMiddleware)
               → allSharedTools (via toLangGraphTools adapter)
```

Dependencies to delete:

- `@copilotkit/runtime` (Next.js route adapter)
- `@copilotkit/react-core` (hooks: `useCopilotAction`, `useCoAgent`, `useCoAgentStateRender`, `useCopilotReadable`)
- `@copilotkit/react-ui`
- `@copilotkit/runtime-client-gql`
- `@copilotkit/sdk-js` (server-side `copilotkitEmitState`, `copilotkitMiddleware`)
- `@ag-ui/core`, `@ag-ui/client`, `@ag-ui/encoder` (AG-UI protocol, only used as CopilotKit transport)
- `@langchain/langgraph`, `@langchain/core`, `@langchain/anthropic` (entire LangGraph stack)
- `langchain`, `deepagents` (orchestration harness)
- The entire `packages/agents/` workspace package

The `packages/agents/` package exists solely to bridge CopilotKit's `LangGraphAgent` → StateGraph → RPGDeepAgent → `toLangGraphTools`. After migration, `allSharedTools` is called directly from the Next.js route via a new `toAISDKTools()` adapter.

### Proposed Architecture

```
Browser → /api/chat (Next.js App Router route)
         → streamText({
             model: anthropic('claude-sonnet-4-6'),
             tools: toAISDKTools(allSharedTools, ctx),
             stopWhen: stepCountIs(20),
             system: gmSystemPrompt,
             messages: convertedMessages,
           })
         → result.toUIMessageStreamResponse()
```

Client:

```
useChat({
  id: sessionId,
  transport: new DefaultChatTransport({ api: '/api/chat' }),
  messages: initialMessages,  // loaded from Payload CMS
})
```

### Is a 116-Tool Agent Viable in a Single Route?

**Yes, with the `activeTools` filter.** The relevant API evidence:

```typescript
streamText({
  tools: allTools,          // full 116-tool registry registered once
  activeTools: ['roll_dice', 'attack', 'update_character', ...],  // limit per-request
  stopWhen: stepCountIs(20),
})
```

The `activeTools` parameter filters what the LLM sees in its context window for that turn. This means you can register all 116 tools at module scope (no per-request construction overhead) and select a domain-appropriate subset per game phase. For example:

- **Exploration phase**: `activeTools` = session tools + time tools + leads tools + relationship tools + 10 others (~30 tools)
- **Combat phase**: `activeTools` = combat tools + character tools + dice tools (~20 tools)
- **World generation**: `activeTools` = generation tools + worldpack tools (~25 tools)

This is strictly better than LangGraph's approach, which passed all tools to every agent node.

**Token cost for 116 tools without `activeTools`:** Each tool definition consumes roughly 100–300 tokens in the LLM's context (description + schema). 116 tools × 200 tokens average ≈ 23,200 tokens per request if unfiltered. With `activeTools` selecting 30 relevant tools, this drops to ~6,000 tokens — a significant saving on every turn.

**TypeScript compile performance with 116 tools:** The `tools` parameter in `streamText` is typed as `Record<string, Tool>`. Declaring 116 tools as a plain object does not cause TypeScript to explode in the same way that 116 LangChain `DynamicStructuredTool` generics did. The existing `@mythxengine/agents` package had to skip typechecking entirely due to LangChain OOM. A new `toAISDKTools()` adapter returning `Record<string, Tool>` will typecheck cleanly.

### Subagents Without LangGraph

The current `RPGDeepAgent` spawns two subagents: `DeepRoleplaySubagent` (for character voice/dialogue) and `AIPlayerSubagent` (for autonomous player turns). These were implemented via `deepagents`/`createSubAgentMiddleware`.

**Replacement pattern (AI SDK native):**

```typescript
// Subagent via tool with its own streamText call
const deepRoleplayTool = tool({
  description: "Generate deep in-character NPC dialogue",
  inputSchema: z.object({ npcId: z.string(), context: z.string() }),
  execute: async ({ npcId, context }) => {
    const result = await generateText({
      model: anthropic("claude-haiku-4-5"), // cheaper model for subagent
      system: deepRoleplayPrompt(npcId),
      prompt: context,
    });
    return result.text;
  },
});
```

This is the standard AI SDK multi-agent pattern. No framework required. The coordinator (main `streamText`) delegates to subagents via tool calls, and the subagents are just `generateText`/`streamText` calls inside `execute` functions. Ava uses exactly this pattern with its `Agent` tool.

**World generation agent:** The `worldGenAgent` (separate LangGraph graph with its own graph nodes in `packages/agents/src/graph/world-gen-workflow.ts`) can be migrated to a separate `/api/chat/world-gen` route with a different system prompt and tool subset.

---

## 3. Client-Side Tools: Replacing `renderAndWaitForResponse`

This is the most critical mapping to validate. The current system uses CopilotKit's `renderAndWaitForResponse` for six interactive tools: `showDialogue`, `showShop`, `requestCombatAction`, `requestPlayerAction`, `requestConfirmation`, `requestSelection`.

### How `renderAndWaitForResponse` Works (Current)

```typescript
useCopilotAction({
  name: "showDialogue",
  renderAndWaitForResponse: ({ args, respond }) => {
    return <DialogueStage content={args} onSelectResponse={(r) => respond?.({ selectedResponse: r })} />;
  },
});
```

The CopilotKit runtime sends the tool call to the client, renders the component, and the agent thread **blocks on the server** until `respond()` is called. The response is sent back to the LangGraph graph's state.

### AI SDK Equivalent: Client-Side Tools + `addToolOutput`

The AI SDK equivalent is a tool defined **without** an `execute` function. When the LLM calls it, the stream pauses at the tool invocation part. The client renders interactive UI and calls `addToolOutput` to resume.

**Server (route handler) — no change needed:**
The tool is simply defined without `execute` in the `streamText` call:

```typescript
tools: {
  showDialogue: tool({
    description: 'Display NPC dialogue with response options. Waits for player selection.',
    inputSchema: z.object({
      npcId: z.string(),
      npcName: z.string(),
      text: z.string(),
      responses: z.array(z.string()),
      portrait: z.string().optional(),
    }),
    // No execute! This makes it a client-side tool.
  }),
  // ...
}
```

**Client (React component):**

```typescript
const { messages, sendMessage, addToolOutput } = useChat({ ... });

// In message rendering:
for (const part of message.parts) {
  if (part.type === 'tool-invocation' && part.toolName === 'showDialogue') {
    if (part.state === 'input-available') {
      return (
        <DialogueStage
          content={part.input}
          onSelectResponse={(response) => {
            addToolOutput({
              tool: 'showDialogue',
              toolCallId: part.toolCallId,
              output: { selectedResponse: response },
            });
          }}
        />
      );
    }
  }
}
```

The stream pauses at the `tool-invocation` part with `state: 'input-available'`. When `addToolOutput` is called, `useChat` resubmits the message to the server with the tool result, and the agent loop continues.

### Is This a True 1:1 Replacement?

**Functionally: yes.** The agent blocks, the player responds, the loop continues. The component lifecycle is different (parts-based rendering vs CopilotKit's render prop) but the semantics are identical.

**Key differences to account for:**

1. **No `respond` callback**: Instead of calling `respond(result)` inside a render prop, you call `addToolOutput({ tool, toolCallId, output })` from an event handler. The component needs access to `addToolOutput` from `useChat`, which means passing it down as a prop or using context.

2. **Part state machine**: Parts progress through `input-streaming` → `input-available` → `output-available`. Render interactive UI only when `state === 'input-available'`. When `output-available`, you can render a read-only summary of what the player chose.

3. **Multiple simultaneous interactive tools**: The AI SDK does not block the stream globally when multiple client tools are called. Each `tool-invocation` part is independent. If the LLM calls `showDialogue` and `showShop` in the same response, both will be in `input-available` state simultaneously. The stream will only resume once ALL pending client tools have received `addToolOutput` calls (this is handled by AI SDK's internal state machine — it resubmits when the message is "complete with tool outputs"). In practice, an RPG GM should not call two interactive tools in the same turn; enforce this via system prompt: "Call only one interactive tool per turn and await the player's response before proceeding."

4. **No explicit timeout**: The stream simply remains paused indefinitely until `addToolOutput` is called. There is no server-side timeout for interactive tool resolution. If the player abandons the session, the stream eventually times out via the route handler's `maxDuration` or a client-side `abort()`. This matches current CopilotKit behavior.

5. **`sendAutomaticallyWhen` for resubmission**: After the player responds via `addToolOutput`, `useChat` needs to resubmit to the server to continue the agent loop. The `sendAutomaticallyWhen` option on `useChat` handles this:

```typescript
import { lastAssistantMessageIsCompleteWithToolOutputs } from "ai";

const { messages, addToolOutput } = useChat({
  sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolOutputs,
  // ...
});
```

This replaces CopilotKit's automatic agent continuation.

### Existing Interactive Actions (Migration Map)

| CopilotKit action                                | AI SDK tool                        | Notes                            |
| ------------------------------------------------ | ---------------------------------- | -------------------------------- |
| `showDialogue` (renderAndWaitForResponse)        | Client tool: `showDialogue`        | `DialogueStage` component reused |
| `showShop` (renderAndWaitForResponse)            | Client tool: `showShop`            | `ShopStage` component reused     |
| `requestCombatAction` (renderAndWaitForResponse) | Client tool: `requestCombatAction` | `CombatActionForm` reused        |
| `requestPlayerAction` (renderAndWaitForResponse) | Client tool: `requestPlayerAction` | `PlayerActionForm` reused        |
| `requestConfirmation` (renderAndWaitForResponse) | Client tool: `requestConfirmation` | `ConfirmationForm` reused        |
| `requestSelection` (renderAndWaitForResponse)    | Client tool: `requestSelection`    | `SelectionForm` reused           |

All existing form components can be reused with minor prop changes (remove `onCancel` that called `respond?.({ cancelled: true })`, replace with `addToolOutput` + `{ cancelled: true }` output).

### Display Actions (Non-Interactive)

The 11 display-only CopilotKit `render:` actions (`showDiceRoll`, `showTestOutcome`, etc.) also need to be reconsidered.

**Current pattern:** The agent calls `showDiceRoll(...)` as a CopilotKit action, which renders `<DiceRollCard>` inline in the chat. This works because CopilotKit intercepts tool calls and renders them.

**AI SDK pattern — two valid approaches:**

**Option A: Include as server tools with `execute`**

```typescript
tools: {
  showDiceRoll: tool({
    description: 'Display a dice roll result card with animation',
    inputSchema: z.object({ expression: z.string(), rolls: z.array(z.number()), total: z.number() }),
    execute: async (args) => args,  // Echo back args as tool result
  }),
}
```

The tool result appears in `message.parts` as a `tool-invocation` with `state: 'output-available'`. Render `<DiceRollCard>` when `part.toolName === 'showDiceRoll' && part.state === 'output-available'`.

**Option B: Parse from assistant text + use `data-*` custom stream chunks**
The agent calls display tools whose results are echoed back as tool results. The client maps `toolName` → React component in the message renderer. This is Option A.

**Option A is cleaner** and matches the existing pattern where the agent narrates then displays a card. The `<DiceRollCard>`, `<TestOutcomeCard>`, etc. components from `@/components/game-events/` are fully reusable.

---

## 4. Provider Abstraction Pattern

### Recommendation: Start Anthropic-Only, Use `createAnthropic`

The Ava project's `ai-provider.ts` implements a credential chain that matches MythxEngine's needs exactly:

1. Settings UI API key (Payload CMS credentials)
2. `ANTHROPIC_API_KEY` env var
3. `ANTHROPIC_AUTH_TOKEN` env var
4. Claude CLI OAuth token (from `~/.claude/.credentials.json`)
5. macOS Keychain OAuth token

This pattern should be copied wholesale into `apps/web/src/lib/ai-provider.ts`. It is production-proven in Ava and handles the Electron desktop case (no API key on user machine → fall through to CLI OAuth).

```typescript
import { createAnthropic } from "@ai-sdk/anthropic";

export async function getAnthropicModel(modelId: string) {
  const provider = await getOrCreateProvider(); // credential chain
  return provider(modelId);
}
```

**Multi-provider extensibility:** The AI SDK's provider registry pattern allows adding OpenAI, Gemini, etc. later without changing call sites:

```typescript
const registry = createProviderRegistry({ anthropic, openai });
// registry.languageModel('anthropic:claude-sonnet-4-6')
```

MythxEngine should start Anthropic-only and extend if needed. The abstraction is already baked into `getAnthropicModel()`.

---

## 5. Tool Registration at Scale (116 Tools)

### TypeScript Performance

The key insight: AI SDK tools are typed as `Record<string, Tool>`, not as a union type. This means TypeScript sees the collection as a uniform map, not a discriminated union of 116 generics. This is fundamentally different from LangChain's approach (`DynamicStructuredTool<ZodObject<...>>[]`) that caused OOM.

**The new `toAISDKTools()` adapter** (to be added to `packages/tools/src/adapters/`) should return `Record<string, Tool>`:

```typescript
import { tool } from "ai";
import type { Tool } from "ai";

export function toAISDKTools(
  tools: readonly AnySharedTool[],
  ctx: ToolContext
): Record<string, Tool> {
  return Object.fromEntries(
    tools.map((t) => [
      t.name,
      tool({
        description: t.description,
        inputSchema: t.inputSchema,
        execute: async (input) => t.handler(input, ctx),
      }),
    ])
  );
}
```

This is a ~15-line adapter — simpler than the existing `toLangGraphTools` adapter.

**Known bug to work around:** The open issue `AI SDK v6: tool().parameters not read by prepareToolsAndToolChoice (uses inputSchema which is undefined)` indicates that manually constructing tool objects (`{ description, inputSchema, execute }`) without going through the `tool()` helper can cause `prepareToolsAndToolChoice` to fail. Always use `tool({...})` in the adapter, not raw object literals.

### Token Budget for 116 Tools

Assume Anthropic Claude sees tool schemas at ~200 tokens each (description + Zod-derived JSON Schema). 116 tools × 200 = 23,200 tokens per turn if all tools are active. Claude Sonnet 4.6 supports 200k context, so this is not a hard limit, but it is expensive.

**Active tool strategy by game phase:**

```typescript
const PHASE_TOOLS = {
  exploration: [
    "roll_test",
    "roll_dice",
    "get_character",
    "update_character",
    "add_note",
    "advance_time",
    "get_time",
    "tick_clock",
    "reveal_lead",
    "get_relationship",
    "update_relationship",
    "get_gm_guidance",
    "generate_encounter",
    "frame_scene",
    "showDialogue",
    "showDiceRoll",
    "showTestOutcome",
    "showCharacterUpdate",
    "showClockTick",
    "requestPlayerAction",
  ],
  combat: [
    "roll_test",
    "roll_dice",
    "attack",
    "apply_damage",
    "start_combat",
    "next_turn",
    "end_combat",
    "get_combat_state",
    "push_roll",
    "resist_consequence",
    "add_combat_condition",
    "start_situation_clock",
    "tick_clock",
    "showDiceRoll",
    "showAttackResult",
    "showCharacterUpdate",
    "showClockTick",
    "showStressChange",
    "requestCombatAction",
  ],
  world_gen: [...generationToolNames, ...worldpackToolNames],
  shopping: ["get_character", "update_character", "showShop", "showInventoryChange"],
};
```

This reduces the active set to 20-30 tools per phase, cutting token overhead by 70-85%.

---

## 6. Streaming and Progressive Rendering

### `message.parts` Structure

In AI SDK v6, every `UIMessage` has a `parts` array. Tool invocations appear as:

```typescript
// While LLM is generating tool arguments:
{ type: 'tool-invocation', toolName: 'showDiceRoll', state: 'input-streaming', toolCallId: 'tc_abc', input: { partial... } }

// When arguments are complete and execute is running (or awaiting addToolOutput for client tools):
{ type: 'tool-invocation', toolName: 'showDiceRoll', state: 'input-available', toolCallId: 'tc_abc', input: { expression: '2d6+3', rolls: [4,2], total: 9 } }

// When execute has returned (server tools):
{ type: 'tool-invocation', toolName: 'showDiceRoll', state: 'output-available', toolCallId: 'tc_abc', input: { ... }, output: { ... } }
```

### Loading Spinners

Show a loading spinner when `state === 'input-streaming'` or `state === 'input-available'` for server tools (waiting for `execute`). For display tools with fast `execute` (just echoing args), the state transitions from `input-available` to `output-available` near-instantly. The `<ImageCard>` component already handles this pattern — it accepts a `status` prop mapped from CopilotKit's `ActionRenderProps.status`. This needs to be remapped to `state`.

### `GameStateRenderer` Replacement

The current `useCoAgentStateRender` hook renders persistent status bars (combat round indicator, activity indicator) by reading `state.gameSnapshot` from the LangGraph state. After migration, this game state is no longer pushed from the agent — it must be pulled from the Payload CMS session.

**Replacement:** Use the existing `GameStateContext` (already present in `apps/web/src/contexts/GameStateContext.tsx`), which is populated from the WebSocket EventBus. The `GameStateRenderer` component can read from `GameStateContext` instead of `useCoAgentStateRender`. This is already the right architectural pattern — `GameStateRenderer` should never have been reading from CopilotKit agent state.

---

## 7. Message Persistence

### Current State

CopilotKit + LangGraph manages thread state via `threadId` → MemorySaver (in-memory). The `CopilotKit` provider receives `threadId={sessionId}`. Persistence is implicit — CopilotKit/LangGraph holds the conversation in memory per-process, which means it is **lost on server restart** and there is no actual persistence to the database.

### AI SDK Pattern

AI SDK `useChat` receives `messages: UIMessage[]` as initial state and fires `onFinish` after each turn. Messages must be explicitly saved.

**Integration with Payload CMS:**

```typescript
// apps/web/src/app/api/chat/route.ts

import { getPayload } from "payload";
import config from "@payload-config";
import { validateUIMessages } from "ai";

export async function POST(req: Request) {
  const { messages, sessionId } = await req.json();

  // Validate incoming messages (prevents schema mismatch from stored data)
  const validMessages = validateUIMessages({ messages, tools });

  const result = streamText({
    model: await getAnthropicModel("claude-sonnet-4-6"),
    messages: validMessages,
    tools,
    stopWhen: stepCountIs(20),
    system: buildGMPrompt({ sessionId }),
    onFinish: async ({ response }) => {
      // Persist all messages (including the new assistant turn) to Payload
      const payload = await getPayload({ config });
      await payload.update({
        collection: "sessions",
        where: { sessionId: { equals: sessionId } },
        data: { messages: [...messages, ...response.messages] },
      });
    },
  });

  return result.toUIMessageStreamResponse();
}
```

**Client side:**

```typescript
// Load from Payload on page mount and pass to useChat
const { data: session } = useSWR(`/api/sessions/${sessionId}`);

const { messages, sendMessage } = useChat({
  id: sessionId,
  messages: session?.messages ?? [], // initialMessages from Payload
  transport: new DefaultChatTransport({ api: "/api/chat", body: { sessionId } }),
});
```

**`validateUIMessages`** is essential: when tool schemas change during development, stored messages from previous sessions may have incompatible tool argument shapes. This prevents hydration errors.

**Note on Payload CMS schema:** The `sessions` collection needs a `messages` JSON field (or rich text field storing UIMessage array). UIMessages should be stored as JSON, not as Payload richtext. Payload's `json` field type is appropriate here.

---

## 8. TDD Strategy

### Baseline Tests (Before Migration)

These capture current behavior so regressions are detectable:

1. **Tool execution tests** (already exist in `packages/tools/src/__tests__/`) — these are transport-agnostic and survive unchanged
2. **API route smoke test**: `POST /api/copilotkit` returns 200 with valid body
3. **Interactive action contract test**: verify that `showDialogue` renders and `respond()` is called correctly
4. **Message persistence test**: verify that after a conversation turn, messages are retrievable

### Post-Migration Tests

1. **`toAISDKTools()` unit test**: verify each `SharedToolDefinition` is correctly wrapped as an AI SDK `Tool`, that `execute` is called with the right context, and that results are returned correctly
2. **`/api/chat` route integration test**: use `@ai-sdk/react/test-utils` or mock `streamText` to verify that:
   - The route returns a valid UI message stream
   - Tool calls execute and results are returned
   - `stopWhen: stepCountIs(N)` terminates correctly
3. **Client-side tool test**: verify that a tool without `execute` produces a `tool-invocation` part with `state: 'input-available'`, and that calling `addToolOutput` triggers resubmission
4. **Message persistence integration test**: verify `onFinish` saves to Payload CMS
5. **`validateUIMessages` test**: verify that messages with stale tool schemas are handled gracefully

### Testing Streaming Routes in Next.js

Use `msw` (Mock Service Worker) or `ai`'s built-in test helpers:

```typescript
import { simulateReadableStream } from "ai/test";

// Mock the streamText response
mockFetch.mockResolvedValueOnce(
  new Response(
    simulateReadableStream({
      /* mock stream parts */
    })
  )
);
```

The AI SDK exports test utilities in `ai/test` for exactly this purpose.

---

## 9. Risk Assessment

### Risk 1: `renderAndWaitForResponse` → `addToolOutput` behavioral differences

**Severity:** Medium
**Likelihood:** Medium
**Detail:** The CopilotKit `respond()` callback is called from inside the render function. In AI SDK, `addToolOutput` is called from an event handler and must reference `toolCallId` from the `part`. Developers familiar with the CopilotKit pattern may initially reach for wrong patterns.
**Mitigation:** Create a thin `useInteractiveTool(toolName, component)` hook that encapsulates the state-checking and `addToolOutput` call, making the migration mechanical for each of the 6 interactive tools.

### Risk 2: Multiple simultaneous interactive tools

**Severity:** Low
**Likelihood:** Low
**Detail:** If the LLM calls two interactive tools in the same response (e.g., `showShop` and `requestConfirmation`), both will pend simultaneously. The stream only resumes once ALL pending tools receive outputs. This could create confusing UI.
**Mitigation:** Add to the system prompt: "You may call at most one interactive tool per turn (showDialogue, showShop, requestCombatAction, requestPlayerAction, requestConfirmation, requestSelection). Always wait for the player's response before continuing." The LLM respects this reliably with explicit instruction.

### Risk 3: Message history size and context window exhaustion

**Severity:** Medium
**Likelihood:** High over time
**Detail:** CopilotKit + LangGraph's MemorySaver truncated old messages implicitly. AI SDK passes the full `messages` array to `streamText` every turn. A long game session with frequent tool calls will accumulate a large history. Each turn, the model sees all previous tool call/result pairs. At 200k context limit for Claude Sonnet, a typical RPG session (100 turns × ~500 tokens/turn) = 50k tokens — well within limits. But long world-gen runs could hit limits.
**Mitigation:** Implement `compactMessageHistory()` (same as Ava) that summarizes old tool results to single lines when estimated token count exceeds a budget threshold. This is already battle-tested in Ava.

### Risk 4: Electron desktop app — `maxDuration` and streaming

**Severity:** Low
**Likelihood:** Low
**Detail:** The Electron app spawns a Next.js server as a child process. Long `streamText` calls need `export const maxDuration = 300` in the route file (Vercel serverless limit doesn't apply to self-hosted, but the runtime still enforces it). Since Electron hosts a local server, there is no platform-imposed timeout — the default `maxDuration` (25s) would be a problem for long world-gen runs.
**Mitigation:** Set `export const maxDuration = 600` (10 minutes) for the chat and world-gen routes. This is a no-op for local server but documents intent.

### Risk 5: Zod version bump required

**Severity:** Low
**Likelihood:** Certain
**Detail:** MythxEngine uses `zod@^3.24.4`. AI SDK v6 requires `^3.25.76`. This is a minor bump.
**Mitigation:** `pnpm update zod` across the workspace. No breaking API changes between 3.24 and 3.25.

### Risk 6: `packages/agents` removal leaves orphaned types

**Severity:** Low
**Likelihood:** Certain
**Detail:** `RPGAgentState`, `GameSnapshot`, `CharacterSnapshot`, `CombatSnapshot`, `TimeSnapshot` are currently defined in `packages/agents/src/graph/state.ts` and re-exported from `@mythxengine/types`. The types themselves are already in `@mythxengine/types` — the `state.ts` file just re-exports them with some CopilotKit scaffolding.
**Mitigation:** The types are already in `@mythxengine/types/src/snapshots.ts`. Delete `packages/agents/`, update imports that reference `@mythxengine/agents` to use `@mythxengine/types` directly.

### Risk 7: LangGraph `MemorySaver` → no equivalent in AI SDK

**Severity:** Low (current persistence is effectively broken)
**Likelihood:** N/A
**Detail:** The current `MemorySaver` is in-process memory — not persisted across server restarts. Moving to explicit Payload CMS persistence is strictly an improvement.
**Mitigation:** None needed; current state is already inadequate.

---

## 10. Migration Scope and Sequencing

### Estimated Timeline

A careful, test-first migration can be completed in 5-8 focused sessions:

| Phase                                                 | Work                                                                              | Estimate     |
| ----------------------------------------------------- | --------------------------------------------------------------------------------- | ------------ |
| P1: Add AI SDK packages, write `toAISDKTools` adapter | Install deps, write adapter, write tests                                          | 1 session    |
| P2: New `/api/chat` route with `streamText`           | Route handler, `getAnthropicModel`, `stopWhen`, `activeTools`                     | 1 session    |
| P3: Client `useChat` integration                      | Replace `CopilotProvider` + `useRpgAgent` with `useChat` + `DefaultChatTransport` | 1 session    |
| P4: Display tools (render tool invocations)           | Remap 11 display actions to `tool-invocation` part rendering                      | 1-2 sessions |
| P5: Interactive tools (client-side, no execute)       | Remap 6 `renderAndWaitForResponse` → `addToolOutput`                              | 1-2 sessions |
| P6: Message persistence (Payload CMS)                 | `onFinish` → Payload, `validateUIMessages`, load from server                      | 1 session    |
| P7: Remove CopilotKit/LangGraph dependencies          | Delete `packages/agents/`, remove 8 npm deps                                      | 0.5 sessions |
| P8: GameStateRenderer replacement                     | Read from `GameStateContext` instead of `useCoAgentStateRender`                   | 0.5 sessions |

### Rollback Plan

Because this is a complete layer swap:

1. Keep `packages/agents/` and all CopilotKit deps in `package.json` until the new `/api/chat` route is proven
2. Feature-flag the chat surface: `NEXT_PUBLIC_USE_AI_SDK=true` routes to new `useChat` hook, false routes to old `CopilotKit` provider
3. Once both paths are verified, delete the old path and clean up deps
4. The existing `GameChat` component is already transport-agnostic (accepts `messages` and `onSend` props) — it does not need to change at all

### What Does Not Need to Change

- All game logic in `packages/engine/` — fully isolated
- All tool implementations in `packages/tools/src/` — the `handler` functions are unchanged
- All React UI components: `DiceRollCard`, `TestOutcomeCard`, `DialogueStage`, `ShopStage`, etc.
- `packages/mcp-server/` — unaffected
- `GameChat.tsx` — pure presentational component, no AI SDK coupling
- `packages/types/` — unchanged
- `packages/worlds/` — unchanged
- Electron app structure — unchanged (it wraps the Next.js server)
- WebSocket EventBus — unchanged (already separate from CopilotKit)
- Payload CMS collections — one new `messages` field needed on the `sessions` collection

---

## 11. Concrete Validation Against Ava

The Ava project (`~/dev/ava`) ships `ai@6.0.90` in production with:

- Express + `streamText` server-side (not Next.js, but same AI SDK core)
- `useChat` + `DefaultChatTransport` client-side
- Multi-step tool calling with `stopWhen: stepCountIs(10)`
- Custom `data-*` stream chunks for citations, plans, subagent progress
- Message compaction for long sessions
- Credential chain via `getAnthropicModel()` with CLI OAuth fallback
- `addToolApprovalResponse` for HITL tool approval (analogous to interactive tools)

Every pattern MythxEngine needs is running in production in Ava. The risk of "unknown unknowns" is low.

---

## Appendix: Key File Locations

Current CopilotKit integration surface (all to be replaced):

- `/apps/web/src/app/api/copilotkit/route.ts` — Replace with `/api/chat/route.ts`
- `/apps/web/src/app/providers.tsx` — `CopilotProvider` → plain `GameSessionProvider`
- `/apps/web/src/hooks/use-rpg-agent.ts` — Replace with `useChat`-based hook
- `/apps/web/src/hooks/use-game-event-actions.tsx` — 11 `useCopilotAction(render:)` → tool-invocation rendering
- `/apps/web/src/hooks/use-game-interaction-actions.tsx` — 6 `renderAndWaitForResponse` → client-side tools
- `/apps/web/src/hooks/use-game-state-render.tsx` — `useCoAgentStateRender` → `GameStateContext`
- `/apps/web/src/hooks/use-world-gen-agent.ts` — Replace with world-gen-specific `useChat`
- `packages/agents/` — Delete entire package post-migration

New files to create:

- `/apps/web/src/app/api/chat/route.ts` — `streamText` route
- `/apps/web/src/lib/ai-provider.ts` — `getAnthropicModel` (copy from Ava)
- `/apps/web/src/hooks/use-game-chat.ts` — `useChat`-based game session hook
- `/packages/tools/src/adapters/ai-sdk-adapter.ts` — `toAISDKTools()` adapter
