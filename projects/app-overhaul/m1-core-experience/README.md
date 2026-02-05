# M1: Core Experience

**Status**: ⏳ Pending M0 completion
**Duration**: 4-6 weeks
**Dependencies**: M0 must be 100% complete
**Parallel Work**: Multiple phases can run simultaneously

---

## Overview

M1 delivers a fully playable solo mode with AI GM + AI party members. Players experience complete TTRPG sessions without needing other humans. This is the core value proposition of MythxEngine.

### Success Metric

**Definition of Done**: A solo player can start a new session, play through combat/exploration/dialogue for 30+ minutes, and complete an adventure from start to finish without ever typing in chat.

---

## Phases

| Phase | File | Duration | Depends On | Can Parallelize |
|-------|------|----------|------------|-----------------|
| 1 | [phase-1-agent-stage-control.md](./phase-1-agent-stage-control.md) | 2 weeks | M0 | Phase 3, 5, 6 |
| 2 | [phase-2-multiplayer-interrupts.md](./phase-2-multiplayer-interrupts.md) | 2 weeks | Phase 1 | Phase 5, 6 |
| 3 | [phase-3-image-integration.md](./phase-3-image-integration.md) | 1 week | M0 | Phase 1, 5, 6 |
| 4 | [phase-4-engine-flows.md](./phase-4-engine-flows.md) | 2 weeks | Phase 1 | Phase 5, 6 |
| 5 | [phase-5-scene-framing.md](./phase-5-scene-framing.md) | 1 week | M0 | Phase 1, 3, 6 |
| 6 | [phase-6-inventory-ui.md](./phase-6-inventory-ui.md) | 2 weeks | M0 | Phase 1, 3, 4, 5 |

---

## Dependency Graph

```
M0 Complete
    │
    ├──────────────┬──────────────┬──────────────┬──────────────┐
    ▼              ▼              ▼              ▼              ▼
 Phase 1        Phase 3        Phase 5        Phase 6     (parallel)
 Agent Stage    Image Gen      Scene Frame    Inventory
 Control                                       UI
    │              │              │              │
    │              │              │              │
    ▼              │              │              │
 Phase 2           │              │              │
 Interrupts        │              │              │
    │              │              │              │
    ▼              │              │              │
 Phase 4           │              │              │
 Engine Flows      │              │              │
    │              │              │              │
    └──────────────┴──────────────┴──────────────┘
                   │
                   ▼
            M1 COMPLETE
```

---

## Critical Path (Solo Developer)

If working alone, follow this sequence:

**Week 1-2**: Phase 1 (Agent Stage Control) - CRITICAL
**Week 3-4**: Phase 2 (Multiplayer Interrupts) - CRITICAL
**Week 5**: Phase 3 (Image Integration) - HIGH VALUE
**Week 6-7**: Phase 4 (Engine Flows) - HIGH VALUE
**Week 8**: Phase 5 (Scene Framing) - MEDIUM (can defer)
**Week 9-10**: Phase 6 (Inventory UI) - MEDIUM (can defer)

**Minimum Viable M1**: Phases 1-4 complete (weeks 1-7)
**Full M1**: All phases complete (weeks 1-10)

---

## Parallel Workstreams (Team)

If you have multiple developers, assign workstreams:

### Workstream A: Agent & Core Flow (Backend-heavy)
- **Owner**: Backend Lead
- **Phases**: 1, 2, 4
- **Duration**: 6 weeks sequential
- **Critical**: This is the blocking path

### Workstream B: Visual & Media (Frontend-heavy)
- **Owner**: Frontend/ML Lead
- **Phases**: 3, 5
- **Duration**: 2 weeks parallel
- **Can Start**: After M0

### Workstream C: Features (Full-stack)
- **Owner**: Feature Developer
- **Phases**: 6
- **Duration**: 2 weeks
- **Can Start**: After M0

---

## Phase Summaries

### Phase 1: Agent-Driven Stage Control (2 weeks)

**Goal**: Agent emits stage transitions directly, driving UI without chat dependency.

**Key Deliverables**:
- `set_stage` tool for agent
- Stage transition events
- StageContext in frontend
- Solo session progresses without chat input

**Why Critical**: This is the paradigm shift from "chat as interface" to "stage as interface"

---

### Phase 2: Multi-Player Interrupts + AI Party (2 weeks)

**Goal**: Support all interrupt patterns, AI party auto-responds in solo mode.

**Key Deliverables**:
- SINGLE_PLAYER, ALL_SIMULTANEOUS, ALL_SEQUENTIAL patterns
- InterruptCoordinator in agent
- AI player subagent for auto-response
- Timeout + default handling

**Why Critical**: Solo mode needs AI party members to feel like real players

---

### Phase 3: Image Integration (1 week)

**Goal**: Auto-generate scene images on location changes, NPC portraits on introduction.

**Key Deliverables**:
- `generate_scene_image` tool
- Location change → image gen trigger
- NPC portrait generation
- MediaStage display

**Why High Value**: Visual storytelling is core brand promise (16-bit aesthetic)

---

### Phase 4: Engine-Driven Flows (2 weeks)

**Goal**: Shop, rest, dialogue stages work via interrupts, not chat.

**Key Deliverables**:
- ShopStage component
- RestStage component
- Shop tools (browse, buy, sell)
- Rest tools (recover HP/stress)
- NPC dialogue from world pack

**Why High Value**: These are core RPG activities, need proper UI

---

### Phase 5: Scene Framing (1 week)

**Goal**: Auto-detect pacing issues, suggest scene cuts, generate scene descriptions.

**Key Deliverables**:
- `analyze_scene` tool (detect dragging/rushed)
- `suggest_scene_cut` tool
- `frame_scene` tool (generate descriptions)
- Scene pacing panel in GMView

**Why Medium**: Nice-to-have for polish, not blocking

---

### Phase 6: Inventory UI (2 weeks)

**Goal**: Visual inventory management with drag-and-drop.

**Key Deliverables**:
- InventoryPanel component (grid)
- EquipmentGrid component (slots)
- ItemTooltip component
- Drag-and-drop between inventory/equipment
- Event subscriptions for real-time updates

**Why Medium**: Backend tools exist, can use chat commands as fallback

---

## Success Criteria

### M1 Complete When:

**Technical**:
- [ ] Solo session runs start-to-finish without chat
- [ ] AI party members respond to interrupts automatically
- [ ] Scene images appear on location changes
- [ ] Shop/rest/dialogue stages work
- [ ] Player can manage inventory visually

**User Experience**:
- [ ] New player completes 30-minute session
- [ ] AI party feels like real players
- [ ] Stage transitions feel natural
- [ ] No confusing "stuck" moments
- [ ] Visual polish meets 16-bit aesthetic

**Quality**:
- [ ] No critical bugs in core flow
- [ ] Tests cover interrupt patterns
- [ ] Performance meets targets (<5s AI response)
- [ ] WebSocket sync stable

---

## Testing Strategy

### Unit Tests
- Interrupt coordinator logic
- AI player subagent behavior
- Stage transition state machine

### Integration Tests
- Full solo session flow
- AI party auto-response
- Image generation pipeline
- Shop/rest flows end-to-end

### Manual Playtest
- 30-minute solo session by team member
- 30-minute solo session by non-team tester
- Feedback form for UX issues

---

## Risk Matrix

| Risk | Impact | Mitigation | Phase |
|------|--------|------------|-------|
| AI agent latency >5s ruins pacing | 🔴 HIGH | Use Haiku for AI players, implement streaming | Phase 2 |
| Image generation too slow | 🟡 MEDIUM | Cache aggressively, show placeholder | Phase 3 |
| Interrupt patterns too complex | 🟡 MEDIUM | Start with SINGLE_PLAYER, add others incrementally | Phase 2 |
| Shop/rest UI feels clunky | 🟢 LOW | Iterate on design, reference existing RPGs | Phase 4 |

---

## Outputs for M2

M1 provides these foundations for M2 (Multiplayer):

- ✅ Interrupt system that supports multi-player patterns
- ✅ Stage-driven UI (not chat-driven)
- ✅ AI player subagent (can be used for human fallback)
- ✅ Real-time event system via WebSocket
- ✅ Complete solo experience to test against

---

## Phase Status Tracking

| Phase | Status | Completion % | Blocker | Est. Complete |
|-------|--------|--------------|---------|---------------|
| 1 | ⏳ Pending M0 | 0% | M0 not done | Week 2 |
| 2 | ⏳ Pending Phase 1 | 0% | Phase 1 | Week 4 |
| 3 | ⏳ Pending M0 | 0% | M0 not done | Week 5 |
| 4 | ⏳ Pending Phase 1 | 0% | Phase 1 | Week 7 |
| 5 | ⏳ Pending M0 | 0% | M0 not done | Week 8 |
| 6 | ⏳ Pending M0 | 0% | M0 not done | Week 10 |

Update this table weekly during M1 implementation.

---

## Related Documents

- **Reference**: `docs/dev/app-overhaul-prd.md` (original vision)
- **Reference**: `projects/web-app-architecture/` (detailed UI specs)
- **Reference**: `handoffs/024-app-layout-ia.md` (layout patterns)

---

**Next Milestone**: [M2: Multiplayer](../m2-multiplayer/README.md)
