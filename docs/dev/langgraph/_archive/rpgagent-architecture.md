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

# RPG Agent Architecture

## Overview

This document traces the complete request flow from the user clicking "send" in the browser to the agent processing the message and returning a response.

## System Components

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              FRONTEND (apps/web)                            │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  URL: /world/{worldId}/session/{sessionId}                                  │
│       └── params extracted via useParams()                                  │
│                                                                             │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │ CopilotProvider (providers.tsx)                                      │   │
│  │   props: { sessionId }                                               │   │
│  │   ├── runtimeUrl="/api/copilotkit"                                   │   │
│  │   ├── agent="rpgAgent"                                               │   │
│  │   └── threadId={sessionId}  ← THIS SHOULD SET THE THREAD ID         │   │
│  │                                                                       │   │
│  │   ┌─────────────────────────────────────────────────────────────┐   │   │
│  │   │ GameInterface (page.tsx)                                     │   │   │
│  │   │   └── useRpgAgent(sessionId, worldId)                        │   │   │
│  │   │         ├── useCopilotReadable("session id", sessionId)      │   │   │
│  │   │         ├── useCopilotReadable("world pack id", worldId)     │   │   │
│  │   │         └── useAgent({ agentId: "rpgAgent" })                │   │   │
│  │   │                                                               │   │   │
│  │   │   ┌─────────────────────────────────────────────────────┐   │   │   │
│  │   │   │ ChatInterface (chat-interface.tsx)                   │   │   │   │
│  │   │   │   └── useRpgAgent(sessionId, worldId)                │   │   │   │
│  │   │   │         └── agent.addMessage() + agent.runAgent()    │   │   │   │
│  │   │   └─────────────────────────────────────────────────────┘   │   │   │
│  │   └─────────────────────────────────────────────────────────────┘   │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      │ POST /api/copilotkit
                                      │ (CopilotKit AG-UI protocol)
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                         API ROUTE (apps/web)                                │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  /api/copilotkit/route.ts                                                   │
│    │                                                                        │
│    ├── CopilotRuntime({ agents: { rpgAgent: LangGraphAgent(...) } })        │
│    │                                                                        │
│    └── LangGraphAgent({                                                     │
│          deploymentUrl: "http://localhost:8123",                            │
│          graphId: "rpgAgent"                                                │
│        })                                                                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      │ LangGraph Protocol
                                      │ POST /threads/{threadId}/runs/stream
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       LANGGRAPH SERVER (apps/agent)                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  langgraph.json: { graphs: { "rpgAgent": "./src/agent.ts:graph" } }         │
│                                                                             │
│  agent.ts:                                                                  │
│    └── createRPGGraph({                                                     │
│          sessionManager,                                                    │
│          worldPackManager,                                                  │
│          getAgent: createAgentForSession                                    │
│        })                                                                   │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     GRAPH BUILDER (packages/agents)                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  graph/builder.ts: createRPGGraph()                                         │
│                                                                             │
│  StateGraph Structure:                                                      │
│                                                                             │
│      ┌──────────────────────────────────────────────────────────┐          │
│      │                                                          │          │
│      │   START                                                  │          │
│      │     │                                                    │          │
│      │     ▼                                                    │          │
│      │   ┌─────────────────┐                                    │          │
│      │   │ routeFromStart  │ ─── if !initialized ───▶ initialize│          │
│      │   └─────────────────┘                                    │          │
│      │           │                                              │          │
│      │           │ if initialized                               │          │
│      │           ▼                                              │          │
│      │   ┌─────────────────┐      ┌─────────────────┐          │          │
│      │   │  initialize     │ ───▶ │   rpg_agent     │          │          │
│      │   └─────────────────┘      └─────────────────┘          │          │
│      │                                    │                     │          │
│      │                                    ▼                     │          │
│      │                            ┌─────────────────┐          │          │
│      │                            │ shouldContinue  │          │          │
│      │                            └─────────────────┘          │          │
│      │                                    │                     │          │
│      │                    ┌───────────────┴───────────────┐    │          │
│      │                    │                               │    │          │
│      │           if pendingInterrupt              if no interrupt         │
│      │                    ▼                               ▼    │          │
│      │           ┌─────────────────┐               ┌──────┐   │          │
│      │           │ wait_for_input  │               │ END  │   │          │
│      │           └─────────────────┘               └──────┘   │          │
│      │                    │                                    │          │
│      │                    └────────────▶ rpg_agent             │          │
│      │                                                          │          │
│      └──────────────────────────────────────────────────────────┘          │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Shared Tools (packages/tools)

The `@mythxengine/tools` package provides 16 transport-agnostic shared tools:

| Domain     | Tools                                                                      | Count |
| ---------- | -------------------------------------------------------------------------- | ----- |
| Dice       | `roll_dice`, `roll_test`, `roll_custom_test`                               | 3     |
| Sessions   | `list_sessions`, `create_session`, `load_session`                          | 3     |
| World Pack | `list_world_packs`, `load_world_summary`                                   | 2     |
| Characters | `get_character`, `create_character`, `update_character`, `list_characters` | 4     |
| Time       | `get_time`, `advance_time`                                                 | 2     |
| Notes      | `add_note`, `search_notes`                                                 | 2     |

### Tool Distribution

**COORDINATOR_TOOLS** (12 tools) - The main agent receives:

```
load_session, load_world_summary, roll_dice, roll_test,
get_character, create_character, update_character, list_characters,
get_time, advance_time, add_note, search_notes
```

**GM_RESEARCHER_TOOLS** (5 tools):

```
load_world_summary, load_session, list_characters, get_character, search_notes
```

**AI_PLAYER_TOOLS** (4 tools):

```
roll_dice, roll_test, get_character, list_characters
```

### Tools Still in MCP Server (Not Yet Migrated)

These tools exist in `packages/mcp-server` but haven't been migrated to shared tools:

- **World lookups**: `get_location`, `get_npc`, `get_monster`, `get_situation`, `get_arc`
- **Combat**: `start_combat`, `attack`, `apply_damage`, `end_combat`, `get_combat_state`
- **Leads/clues**: `search_leads`, `get_discovered_leads`, `reveal_lead`
- **Relationships**: `get_relationship`, `update_relationship`
- **GM guidance**: `get_gm_guidance`

---

## Phase Detection & Prompt Composition

### Game Phases

The agent detects the current game phase from session state (`rpg-deep-agent.ts`):

```typescript
type GamePhase = "session-selection" | "world-creation" | "character-creation" | "gameplay";

function detectGamePhase(session, worldPackId): GamePhase {
  if (!session) return "session-selection";
  if (!worldPackId) return "world-creation";
  if (Object.keys(session.characters).length === 0) return "character-creation";
  return "gameplay";
}
```

### Dynamic Prompt Composition

System prompts are composed dynamically based on phase and tone:

```
┌─────────────────────────────────────────────────────────────┐
│  Base System Prompt (deep-agent/system.md)                  │
│    ~260 lines of core GM guidance                           │
├─────────────────────────────────────────────────────────────┤
│  + Phase-Specific Prompt (if applicable)                    │
│    - phase-session-selection.md (no session)                │
│    - phase-gameplay.md (active gameplay)                    │
├─────────────────────────────────────────────────────────────┤
│  + Tone Guidance (if tone set in session)                   │
│    - tone-guidance.md with vocabulary for:                  │
│      dark, heroic, comedy, mystery, horror                  │
└─────────────────────────────────────────────────────────────┘
```

Composition happens in `loadSystemPrompt()`:

```typescript
async function loadSystemPrompt(sessionId, worldPackId, phase, tone): Promise<string> {
  let prompt = compileTemplate(baseTemplate, { SESSION_ID, WORLD_PACK_ID });

  if (phase) {
    const phasePrompt = await loadPhasePrompt(phase);
    if (phasePrompt) prompt += "\n\n---\n\n" + phasePrompt;
  }

  if (tone) {
    const toneGuidance = await loadToneGuidance(tone);
    if (toneGuidance) prompt += "\n\n---\n\n" + toneGuidance;
  }

  return prompt;
}
```

---

## Request Flow (Step by Step)

### Phase 1: Frontend Sends Message

```
1. User types message in ChatInterface
2. handleSend() is called:
   - agent.addMessage({ role: "user", content: "lets continue" })
   - agent.runAgent()

3. CopilotKit serializes request with:
   - messages: [...conversation history...]
   - copilotkit: { actions: [...], context: [...readable values...] }
   - threadId: from CopilotKit provider (SHOULD be sessionId from URL)
```

### Phase 2: API Route

```
4. POST /api/copilotkit receives request
5. CopilotRuntime routes to LangGraphAgent("rpgAgent")
6. LangGraphAgent forwards to LangGraph server:
   - POST http://localhost:8123/threads/{threadId}/runs/stream
```

### Phase 3: LangGraph Server

```
7. LangGraph server receives request
8. Looks up graph "rpgAgent" from langgraph.json
9. Loads thread state from MemorySaver (or creates new thread)
10. Runs graph with state + config:
    - state.messages = [...from request...]
    - state.copilotkit = { actions, context }
    - config.configurable.thread_id = {threadId from request}
```

### Phase 4: Initialize Node

```
11. routeFromStart() checks: state.initialized && state.sessionId
    - If false → go to "initialize"
    - If true → go to "rpg_agent"

12. initializeNode() runs:
    a. Extract copilotkit context:
       copilotkitContext = state.copilotkit?.context

    b. Try to get sessionId (priority order):
       1. state.sessionId (from previous run)
       2. parseContextFromMessages()  ← [SYSTEM:CONTEXT] message
       3. extractFromContext(context, "session id")  ← useCopilotReadable
       4. config.configurable.thread_id              ← from LangGraph
       5. crypto.randomUUID()                        ← last resort

    c. Try to get worldPackId (same priority order)

    d. Load or create session:
       - sessionManager.get(sessionId)
       - If not found: sessionManager.getOrCreate(sessionId, name)

    e. Build gameSnapshot from session

    f. Emit state via copilotkitEmitState()

    g. Return { sessionId, worldPackId, gameSnapshot, initialized: true }
```

### Phase 5: RPG Agent Node

```
13. rpgAgentNode() runs:
    a. Get or create deep agent:
       - getAgentCached(sessionId, worldPackId)
       - If not cached: createAgentForSession(sessionId, worldPackId)
       - Agent created with phase detection and tone-aware prompts

    b. Convert messages to agent format

    c. Invoke deep agent:
       - agent.invoke({ messages })

    d. Extract response content

    e. Update gameSnapshot from session

    f. Emit state via copilotkitEmitState()

    g. Return { messages: [AIMessage(response)], gameSnapshot }
```

### Phase 6: Response

```
14. shouldContinue() checks pendingInterrupt
    - If set → go to "wait_for_input"
    - If not → go to END

15. Graph execution completes
16. LangGraph server streams response back
17. CopilotKit updates agent.messages
18. UI re-renders with new message
```

---

## The Session ID Problem

### Current Issue

The session ID from the URL (`135ca3a9-e53a-4244-a77b-b07eb5edbd79`) may not reach the agent correctly. A different thread ID might be used.

### Where Session ID Should Flow

```
URL params.sessionId
       │
       ▼
CopilotProvider threadId={sessionId}    ← SET HERE
       │
       ▼
CopilotKit internal state
       │
       ▼
POST /api/copilotkit (with threadId in request?)
       │
       ▼
LangGraphAgent sends to LangGraph server
       │
       ▼
config.configurable.thread_id           ← SHOULD ARRIVE HERE
       │
       ▼
initializeNode reads thread_id
       │
       ▼
sessionManager.get(sessionId)           ← LOADS CORRECT SESSION
```

### Debugging Strategy

If session ID isn't flowing correctly, check logs for:

```
[initializeNode] Context from messages: { sessionId, worldPackId }
[initializeNode] Session ID from context message: xxx
[initializeNode] Session ID from CopilotKit context: xxx
[initializeNode] Session ID from config.thread_id: xxx
```

The frontend can inject a `[SYSTEM:CONTEXT]` message to ensure IDs are passed reliably.

---

## Potential Root Causes (Historical)

### Hypothesis A: CopilotKit Ignores threadId Prop

The `<CopilotKit threadId={...}>` prop might not be working as expected in this version. CopilotKit might be generating its own thread IDs.

### Hypothesis B: LangGraphAgent Overrides threadId

The LangGraphAgent class might be generating or overriding the thread ID when making requests to the LangGraph server.

### Hypothesis C: Thread ID Caching

There might be client-side state caching the wrong thread ID. Even after changing the URL, the old thread ID persists.

### Hypothesis D: Multiple CopilotKit Instances

If there are multiple CopilotKit providers or contexts, they might conflict.

---

## Files Involved

| File                                                   | Purpose                                 |
| ------------------------------------------------------ | --------------------------------------- |
| `apps/web/src/app/providers.tsx`                       | CopilotKit provider with threadId       |
| `apps/web/src/hooks/use-rpg-agent.ts`                  | useRpgAgent hook with readable context  |
| `apps/web/src/components/chat-interface.tsx`           | Chat UI, uses useRpgAgent               |
| `apps/web/src/app/world/.../page.tsx`                  | Game page, uses useRpgAgent             |
| `apps/web/src/app/api/copilotkit/route.ts`             | API route, LangGraphAgent               |
| `apps/agent/src/agent.ts`                              | LangGraph graph export                  |
| `packages/agents/src/graph/builder.ts`                 | Graph nodes and routing                 |
| `packages/agents/src/graph/state.ts`                   | State annotation                        |
| `packages/agents/src/rpg-deep-agent.ts`                | Deep agent factory with phase detection |
| `packages/agents/src/subagents/llm-subagents.ts`       | Subagent definitions and tool lists     |
| `packages/prompts/src/raw/deep-agent/system.md`        | Base system prompt (~260 lines)         |
| `packages/prompts/src/raw/deep-agent/phase-*.md`       | Phase-specific prompts                  |
| `packages/prompts/src/raw/deep-agent/tone-guidance.md` | Tone vocabulary guidance                |
