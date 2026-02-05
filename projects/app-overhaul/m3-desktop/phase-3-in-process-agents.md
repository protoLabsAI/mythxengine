# M3 Phase 3: In-Process Agents

**Duration**: 1 week
**Owner**: Agent Lead
**Dependencies**: Phase 2 complete

---

## Overview

Replace LangGraph CLI with direct agent invocation in-process. Remove Python runtime dependency and Redis/Postgres for distributed state.

---

## Sub-Phases

### Sub-Phase 0: Agent Service (2 days)

**Goal**: Create service to invoke agents directly without CLI subprocess.

**Tasks**:
- [ ] Import `@langchain/langgraph` StateGraph
- [ ] Create agent execution wrapper
- [ ] Implement MemorySaver for checkpoints
- [ ] Stream results via event emitter

**Files**:
- `packages/mcp-server/src/services/agent-service.ts` - Core execution
- `packages/tools/src/providers/agent-provider.ts` - Provider integration

**Verification**:
```bash
pnpm test packages/mcp-server
# Agent invocation tests should pass
```

---

### Sub-Phase 1: State Management (2 days)

**Goal**: Replace Redis with in-memory state management.

**Tasks**:
- [ ] Implement MemorySaver for agent checkpoints
- [ ] Store conversation history in memory
- [ ] Persist to SQLite for crash recovery
- [ ] Handle concurrent agent runs

**Acceptance Criteria**:
- [ ] Agent state preserved across turns
- [ ] No external service required
- [ ] Crash recovery works

---

### Sub-Phase 2: Tool Integration (2 days)

**Goal**: Wire agent tools to MCP ecosystem.

**Tasks**:
- [ ] Connect agent tools to MCP registry
- [ ] Handle tool execution errors
- [ ] Stream tool results to frontend
- [ ] Test with sample agents

**Acceptance Criteria**:
- [ ] Agents can use all MCP tools
- [ ] Errors handled gracefully
- [ ] Results stream to UI

---

## Acceptance Criteria

- [ ] Agents run without Python/CLI
- [ ] State persists correctly
- [ ] No external services required
- [ ] Response time < 2s per turn
- [ ] Concurrent agents work