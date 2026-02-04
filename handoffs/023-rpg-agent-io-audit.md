# Handoff: RPG Agent I/O Audit - RPG-MCP vs Rogue-Borg

**Date**: 2026-02-03
**Handoff Number**: 023

---

## Overview/Summary

Comprehensive audit of I/O patterns comparing **RPG-MCP** (this codebase) with **Rogue-Borg** (`~/dev/rogue-borg`) to understand data flow architectures and identify alignment opportunities. This document captures architectural differences, event channel mappings, and prioritized recommendations for evolving RPG-MCP.

## Background/Context

Both projects implement tabletop RPG agent systems with:
- LangGraph-based agent orchestration
- WebSocket-based real-time updates
- Event bus patterns for pub/sub
- Payload CMS for persistence

However, they differ significantly in their server architecture, agent structure, and event routing patterns. This audit identifies what RPG-MCP can learn from Rogue-Borg's more mature patterns.

## Current State

This is a **research/audit handoff** - no code changes were made. The findings are documented below for future implementation work.

---

## 1. I/O Touchpoint Comparison Matrix

### Entry Points

| Touchpoint | RPG-MCP | Rogue-Borg |
|------------|---------|------------|
| **HTTP Server** | Next.js built-in | Custom `server.ts` wrapping Next.js |
| **Agent Entry** | `/api/copilotkit/route.ts` → CopilotKit → LangGraph | Direct LangGraph invoke |
| **Tool Execution** | `/api/tools/execute/route.ts` | LangGraph nodes call tools directly |
| **WebSocket URL** | `ws://host/ws/game/{sessionId}` | `ws://host:3344/ws/game/{sessionId}?role=gm|player|shared` |
| **Default Port** | 3000 | 3344 |

### WebSocket Protocol

| Feature | RPG-MCP | Rogue-Borg |
|---------|---------|------------|
| **Role Support** | Inferred from source | Explicit query param |
| **Actor Tracking** | Basic | Per-session `SessionClients` structure |
| **Ping/Pong** | Not explicit | 30-second heartbeat |
| **Reconnection** | Client exponential backoff | Client + server management |

### Event Channels

| Channel | RPG-MCP | Rogue-Borg | Status |
|---------|---------|------------|--------|
| `session:{id}:chat` | ✓ | ✓ | Aligned |
| `session:{id}:state` | ✓ | ✓ | Aligned |
| `session:{id}:interrupt` | ✓ | ✓ | Aligned |
| `session:{id}:agent` | ✓ | ✓ | Aligned |
| `session:{id}:action` | ✓ | ✓ | Aligned |
| `session:{id}:connection` | ✓ | ✓ | Aligned |
| `session:{id}:dice` | ✓ | ✗ | RPG-MCP only |
| `world:{id}:gen` | ✓ | ✗ | RPG-MCP only |
| `session:{id}:ai-actor:{actorId}` | ✗ | ✓ | RB only |
| `campaign:{threadId}:progress` | ✗ | ✓ | RB only |

---

## 2. Event Flow Diagrams

### RPG-MCP Flow

```
Browser (CopilotKit SDK)
    ↓
/api/copilotkit/route.ts
    ↓
CopilotRuntime + LangGraphAgent
    ↓
LangGraph Server (localhost:8123)
    ↓
RPGDeepAgent (packages/agents/src/rpg-deep-agent.ts)
    ↓ (Subagent delegation)
GmResearcher | DeepRoleplay | AiPlayer
    ↓
Shared Tools (packages/tools)
    ↓
ToolContext.eventBus.publish()
    ↓
Event Bus (Memory Provider)
    ↓
WebSocket → Browser (EventBusContext.tsx)
```

### Rogue-Borg Flow

```
Browser (WebSocket)
    ↓
server.ts (Custom HTTP + WS Server)
    ↓
wsAdapter.registerClient()
    ↓
Event Bus (Memory Provider)
    ├──→ WebSocket Adapter (broadcast)
    ├──→ Database Adapter (persist)
    └──→ Agent Adapter (state update)
    ↓
LangGraph (agent/src/game-orchestration.ts)
    ↓ (Router dispatches to subgraph)
Combat | Travel | NPC | Rest | Scene | Intent
    ↓
Tools execute, events emit
    ↓
Clients receive updates
```

---

## 3. Key Architecture Differences

### Agent Structure

| Aspect | RPG-MCP | Rogue-Borg |
|--------|---------|------------|
| **Graph Pattern** | 3 nodes (initialize, rpg_agent, wait) | 7+ subgraph nodes |
| **Delegation** | Middleware-based subagents | Router-dispatched subgraphs |
| **Checkpointing** | In-memory `MemorySaver` | PostgreSQL checkpointer |
| **State** | `RPGAgentStateAnnotation` | `GMWorkflowState` |

### Persistence

| Aspect | RPG-MCP | Rogue-Borg |
|--------|---------|------------|
| **Event Bus** | Per-request via `createPayloadToolContext()` | Server-level singleton |
| **DB Persistence** | Synchronous in tool handlers | Event-driven via `DatabaseAdapter` |
| **Chat Storage** | Not explicit collection | `messages` collection |

---

## 4. Critical Files Reference

### RPG-MCP

| Component | File |
|-----------|------|
| Agent Entry | `apps/agent/src/agent.ts` |
| LangGraph Agent | `packages/agents/src/rpg-deep-agent.ts` |
| Graph Builder | `packages/agents/src/graph/builder.ts` |
| CopilotKit Endpoint | `apps/web/src/app/api/copilotkit/route.ts` |
| Tool Executor | `apps/web/src/app/api/tools/execute/route.ts` |
| WebSocket Context | `apps/web/src/contexts/EventBusContext.tsx` |
| Game State | `apps/web/src/contexts/GameStateContext.tsx` |
| Interrupts | `apps/web/src/contexts/InterruptContext.tsx` |
| Event Bus | `apps/web/src/server/eventBus/index.ts` |
| Event Types | `apps/web/src/server/eventBus/types.ts` |
| Payload Context | `apps/web/src/lib/payload-tool-context.ts` |
| MCP Server | `packages/mcp-server/src/server.ts` |
| Tool Adapter | `packages/tools/src/adapters/langgraph-adapter.ts` |

### Rogue-Borg

| Component | File |
|-----------|------|
| Custom Server | `/Users/kj/dev/rogue-borg/server.ts` |
| Agent Orchestration | `/Users/kj/dev/rogue-borg/agent/src/game-orchestration.ts` |
| Router Node | `/Users/kj/dev/rogue-borg/agent/src/nodes/router.ts` |
| Combat Subgraph | `/Users/kj/dev/rogue-borg/agent/src/nodes/combat/*.ts` |
| WebSocket Adapter | `/Users/kj/dev/rogue-borg/src/server/adapters/wsAdapter.ts` |
| Database Adapter | `/Users/kj/dev/rogue-borg/src/server/adapters/dbAdapter.ts` |
| Event Bus | `/Users/kj/dev/rogue-borg/src/server/eventBus/` |
| Session State Types | `/Users/kj/dev/rogue-borg/packages/types/src/session.ts` |
| GM UI Host | `/Users/kj/dev/rogue-borg/src/app/(frontend)/dashboard/GMSessionHost.tsx` |
| useEventBus Hook | `/Users/kj/dev/rogue-borg/src/app/(frontend)/dashboard/hooks/useEventBus.ts` |

---

## 5. Recommendations for RPG-MCP

### High Priority

1. **Custom Server for WebSocket Control**
   - Adopt Rogue-Borg's `server.ts` pattern
   - Benefit: Better connection lifecycle, ping/pong, graceful shutdown
   - Reference: `/Users/kj/dev/rogue-borg/server.ts`

2. **Role-Based WebSocket Routing**
   - Add `?role=gm|player|shared&actorId=xxx` to WS URL
   - Benefit: Security (targeted interrupts), efficiency (less broadcast)
   - Reference: Rogue-Borg's `wsAdapter.ts`

3. **PostgreSQL Checkpointing**
   - Replace `MemorySaver` with PostgreSQL checkpointer
   - Benefit: Durable agent state, resumable conversations
   - Reference: LangGraph PostgreSQL checkpointer docs

4. **Event-Driven Database Persistence**
   - Add `DatabaseAdapter` subscribing to event channels
   - Benefit: Decoupled persistence, consistent event log
   - Reference: `/Users/kj/dev/rogue-borg/src/server/adapters/dbAdapter.ts`

### Medium Priority

5. **Server-Level Event Bus Singleton**
   - Replace per-request creation with shared instance
   - Benefit: Consistent delivery, easier debugging

6. **Connection Status Tracking**
   - Server-side `SessionClients` registry
   - Benefit: GM visibility into player connections

7. **Subgraph Router Pattern Evaluation**
   - Consider explicit routing for complex workflows
   - Benefit: Clearer separation, easier debugging

---

## 6. Data Flow Summary

### RPG-MCP Data Flow

```
INPUT:
├── CopilotKit SDK (AG-UI protocol) → /api/copilotkit
├── Direct Tool API → /api/tools/execute
├── Session API → /api/sessions
├── WebSocket → EventBusContext (ws://host/ws/game/{sessionId})
└── Interrupt responses → InterruptContext.resolve()

PROCESSING:
├── LangGraph via CopilotKit runtime
├── RPGDeepAgent with middleware subagents
├── Shared tools (packages/tools)
└── PayloadToolContext for DB operations

OUTPUT:
├── Event Bus channels (chat, state, interrupt, agent, action, dice)
├── WebSocket broadcast to all clients
├── Payload CMS persistence (sessions collection)
└── State sync to GameStateContext
```

### Rogue-Borg Data Flow

```
INPUT:
├── WebSocket → server.ts → wsAdapter (ws://host:3344/ws/game/{id}?role=xxx)
├── API Routes → /api/game-sessions/[sessionId]
└── Player responses via WS messages

PROCESSING:
├── Router node dispatches to subgraphs
├── Subgraphs: Combat, Travel, NPC, Rest, Scene, Intent
├── Tools mutate state + emit events
└── PostgreSQL checkpointing for workflow state

OUTPUT:
├── Event Bus channels → multiple adapters
│   ├── wsAdapter → WebSocket clients (role-targeted)
│   ├── dbAdapter → Messages/EventLog persistence
│   └── agentAdapter → Agent state awareness
├── Payload CMS (sessions, messages, eventLogEntries)
└── LangGraph checkpoints (PostgreSQL)
```

---

## Next Steps

This audit is complete. Recommended follow-up tasks:

1. **Plan custom server migration** - Create implementation plan for adopting Rogue-Borg's server.ts pattern
2. **Add PostgreSQL checkpointing** - Replace MemorySaver for durable agent state
3. **Implement DatabaseAdapter** - Event-driven persistence pattern
4. **Add role-based WebSocket routing** - Security and efficiency improvements

---

## Related Documents

- `004-event-bus-payload-architecture.md` - Original event bus design
- `005-payload-event-bus-implementation.md` - Implementation details
- `016-phase2-agent-wiring.md` - Agent integration work
- `017-copilotkit-frontend-actions-events.md` - CopilotKit integration

---

## Verification Checklist

- [ ] Review `apps/web/src/server/eventBus/types.ts` for current channel definitions
- [ ] Compare with Rogue-Borg's event types
- [ ] Test WebSocket connection lifecycle in both systems
- [ ] Evaluate PostgreSQL checkpointer migration complexity
