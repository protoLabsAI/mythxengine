# Handoff: Event Bus + Payload CMS Architecture

**Date**: 2026-01-31
**Handoff Number**: 004

---

## Overview/Summary

Attempted to simplify world generation by using CopilotKit's built-in LangGraph integration for state streaming. Discovered fundamental incompatibility between CopilotKit and LangGraph.js ToolMessage formats. Decision made to adopt the rogue-borg event bus pattern with Payload CMS for persistence, keeping CopilotKit for chat UI only.

## Background/Context

### What Was Attempted

1. **Registered `worldGenAgent`** in CopilotKit runtime alongside `rpgAgent`
2. **Added `copilotkitEmitState()`** calls in world-gen-builder.ts to stream progress
3. **Created `useWorldGenAgent` hook** using `useCoAgent` for state subscription
4. **Deleted custom SSE route** (`/api/generate`) that had JSON parsing issues

### Why It Failed

**CopilotKit + LangGraph.js ToolMessage Incompatibility:**

```
ZodError: toolCallId required (expected camelCase)
LangGraph.js sends: tool_call_id (snake_case)
```

This is a known issue documented in CopilotKit's ecosystem. The state streaming works for simple cases but breaks when tool calls are involved.

**Result:** Agent executes correctly in background, but UI receives no state updates.

### Decision

Adopt **hybrid architecture**:

- **CopilotKit**: Keep for `rpgAgent` chat UI (works well there)
- **Event Bus + WebSocket**: Real-time state updates (world gen progress, multiplayer)
- **Payload CMS**: Persistence layer replacing file-based managers

## Current State

### What Works

- [x] `worldGenAgent` registered and callable via LangGraph server
- [x] Agent executes world generation workflow (seed → wave1 → wave2 → assembly)
- [x] `generate_world_seed` auto-creates sessions
- [x] Tools execute successfully (with some bugs in `save_generation_result`)

### What Doesn't Work

- [ ] CopilotKit state streaming (ToolMessage format mismatch)
- [ ] UI progress updates (stuck on initial phase)
- [ ] `save_generation_result` has bug with monsters parsing

### Files Modified in This Session

| File                                             | Status      | Notes                         |
| ------------------------------------------------ | ----------- | ----------------------------- |
| `apps/web/src/app/api/copilotkit/route.ts`       | Modified    | Added worldGenAgent           |
| `packages/agents/src/graph/world-gen-builder.ts` | Modified    | Added copilotkitEmitState     |
| `apps/web/src/hooks/use-world-gen-agent.ts`      | Created     | CopilotKit hook (not working) |
| `apps/web/src/app/generate/page.tsx`             | Modified    | Uses CopilotKit provider      |
| `packages/tools/src/generation/generate-seed.ts` | Modified    | Auto-creates sessions         |
| `apps/web/src/app/api/generate/route.ts`         | **Deleted** | Was custom SSE handler        |

## Technical Approach: Event Bus Architecture

### Reference Implementation

Based on the rogue-borg event bus pattern:

```
Browser (GM/Player/Shared)
    │
    │ WebSocket: /ws/game/:sessionId?role=gm&actorId=...
    ▼
┌─────────────────────────────────────────────────────────┐
│  server.ts (Custom Next.js Server)                      │
│                                                         │
│  ┌─────────────────┐    ┌─────────────────┐            │
│  │ WebSocketAdapter│◄──►│    Event Bus    │            │
│  │ (ws ↔ bus)      │    │ (MemoryProvider)│            │
│  └─────────────────┘    └─────────────────┘            │
│                              ▲                          │
│                              │                          │
│  ┌─────────────────┐    ┌────┴────────────┐            │
│  │  Payload CMS    │    │  LangGraph      │            │
│  │  (persistence)  │    │  Agent          │            │
│  └─────────────────┘    └─────────────────┘            │
└─────────────────────────────────────────────────────────┘
```

### Key Components

1. **Event Bus Singleton** (`src/server/eventBus/`)
   - Memory provider for dev, Redis for production
   - Uses `globalThis` symbol for cross-module sharing
   - Channel naming: `session:{sessionId}:state`, `session:{sessionId}:chat`

2. **WebSocket Adapter** (`src/server/adapters/wsAdapter.ts`)
   - Handles `/ws/game/:sessionId` connections
   - Routes events to specific clients (GM, Player, Shared)
   - Bidirectional: WS → Event Bus and Event Bus → WS

3. **Client Hook** (`useEventBus`)
   - WebSocket connection with auto-reconnect
   - Reducer-based state management
   - Context provider for React tree

4. **Payload CMS Integration**
   - Collections: Sessions, WorldPacks, Characters, etc.
   - Hooks publish to event bus on document changes
   - Replaces `ISessionManager`, `IWorldPackManager` interfaces

### Channel Mapping for RPG MCP

```typescript
// Proposed channels
const Channels = {
  // World generation progress
  worldGen: (sessionId: string) => `session:${sessionId}:worldgen`,

  // Game state updates
  state: (sessionId: string) => `session:${sessionId}:state`,

  // Chat/narration
  chat: (sessionId: string) => `session:${sessionId}:chat`,

  // Combat updates
  combat: (sessionId: string) => `session:${sessionId}:combat`,

  // Human-in-the-loop interrupts
  interrupt: (sessionId: string) => `session:${sessionId}:interrupt`,
};
```

### Event Types for World Gen

```typescript
// World generation events
interface WorldGenProgressEvent {
  type: "WORLDGEN_PROGRESS";
  payload: {
    phase: "idle" | "seed" | "wave1" | "wave2" | "assembly" | "complete" | "error";
    progress: number;
    message: string;
    worldId?: string;
    error?: string;
  };
}
```

## Integration Points for Payload Team

### 1. Event Bus Access from Payload Hooks

```typescript
// In Payload collection hooks
import { getEventBus, Channels, createEvent, EventTypes } from "@/server/eventBus";

const SessionsCollection: CollectionConfig = {
  hooks: {
    afterChange: [
      async ({ doc, operation }) => {
        const eventBus = getEventBus();
        eventBus.publish(
          Channels.state(doc.id),
          createEvent(EventTypes.STATE_UPDATE, { session: doc })
        );
      },
    ],
  },
};
```

### 2. Replace File-Based Managers

Current interfaces in `@mythxengine/types`:

```typescript
interface ISessionManager {
  get(sessionId: string): Promise<SessionState | null>;
  save(session: SessionState): Promise<void>;
  list(): Promise<SessionSummary[]>;
  delete(sessionId: string): Promise<void>;
}

interface IWorldPackManager {
  get(packId: string): Promise<WorldContentPack | null>;
  save(pack: WorldContentPack): Promise<void>;
  list(): Promise<WorldPackSummary[]>;
  delete(packId: string): Promise<void>;
}
```

Payload implementations would query/mutate collections instead of files.

### 3. Custom Next.js Server

Required for WebSocket support. Key points:

- Use `/ws/*` path, NOT `/api/*` (Payload catches `/api/*`)
- Handle upgrade requests for WebSocket
- Share event bus singleton with Payload process

### 4. World Generation Flow

```
1. User submits campaign seed on /generate
2. API creates Payload document (Session with generation state)
3. Triggers LangGraph worldGenAgent
4. Agent publishes progress to event bus
5. WebSocket broadcasts to /generate page
6. On completion, agent saves WorldPack to Payload
7. UI redirects to /world/:worldId
```

## Acceptance Criteria

For this architecture to be considered complete:

- [ ] Event bus singleton accessible from Payload hooks
- [ ] WebSocket server running on `/ws/*`
- [ ] `useEventBus` hook working for world gen progress
- [ ] Payload collections for Sessions and WorldPacks
- [ ] LangGraph agent publishes to event bus (not CopilotKit)
- [ ] `/generate` page receives real-time progress
- [ ] rpgAgent still works via CopilotKit (hybrid)

## Open Questions/Considerations

1. **Redis vs Memory**: Start with Memory provider, but plan for Redis in production for horizontal scaling

2. **Payload + LangGraph Same Process?**: Need to ensure event bus is shared. Custom server.ts handles both.

3. **CopilotKit Future**: Keep for chat UI, but could eventually migrate to pure event bus if issues persist

4. **Existing EventBus in @mythxengine/tools**: There's already `createInMemoryEventBus()` - should align or replace with rogue-borg pattern

5. **Tool Context Migration**: Tools currently receive `ToolContext` with managers. Need to inject Payload-backed managers.

## Next Steps

### For Payload Team

1. Review this handoff and rogue-borg tutorial
2. Set up Payload collections (Sessions, WorldPacks, Characters)
3. Implement `ISessionManager` and `IWorldPackManager` using Payload
4. Add collection hooks that publish to event bus

### For Frontend Team

1. Implement custom `server.ts` with WebSocket support
2. Port `useEventBus` hook from rogue-borg
3. Update `/generate` page to use WebSocket instead of CopilotKit
4. Keep rpgAgent chat UI on CopilotKit

### For Agent Team

1. Update `world-gen-builder.ts` to publish to event bus instead of `copilotkitEmitState`
2. Fix `save_generation_result` bug with monsters parsing
3. Inject Payload-backed managers into tool context

## Related Documents

- Previous handoff: `handoffs/003-world-gen-orchestration-agent.md`
- CopilotKit docs: https://docs.copilotkit.ai/langgraph/concepts/langgraph
