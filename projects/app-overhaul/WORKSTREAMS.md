# Workstream Organization & Parallelization Guide

**Purpose**: Visual guide for team coordination and parallel work scheduling

---

## Solo Developer Path (Sequential)

If working alone, follow this **critical path**:

```
Week 1-2:   M0 Phase 1 (Engine Overhaul) ...................... BLOCKING
Week 3:     M0 Phase 2 (Type System) .......................... BLOCKING
            M0 Phase 3 (Icon System) .......................... Can overlap

Week 4-5:   M1 Phase 1 (Agent Stage Control) .................. CRITICAL
Week 6-7:   M1 Phase 2 (Interrupts + AI Party) ................ CRITICAL
Week 8:     M1 Phase 3 (Image Integration) .................... HIGH VALUE
Week 9-10:  M1 Phase 4 (Engine Flows) ......................... HIGH VALUE
Week 11:    M1 Phase 5 (Scene Framing) ........................ Optional
Week 12-13: M1 Phase 6 (Inventory UI) ......................... Optional

Week 14-15: M2 Phase 1 (Phone View) ........................... CRITICAL
Week 16:    M2 Phase 2 (Dual Screen Sync) ..................... CRITICAL
Week 17:    M2 Phase 3 (QR Code Sharing) ...................... CRITICAL
Week 18:    M2 Phase 4 (Chat System) .......................... Optional

Week 19-20: M3 Phase 1-2 (SQLite + Agents) .................... CRITICAL
Week 21-22: M3 Phase 3-4 (Electron + Build) ................... CRITICAL
Ongoing:    M3 Phase 5 (Licensing) ............................ Parallel

Week 23:    M4 Phase 1 (Demo) ................................. CRITICAL
Week 24:    M4 Phase 2 (Marketing) ............................ CRITICAL
Ongoing:    M4 Phase 3 (Content) .............................. Parallel
Week 25:    M4 Phase 4 (Launch Prep) .......................... CRITICAL

TOTAL: 25 weeks (~6 months)
```

**Deferred to Post-Launch**:
- M1 Phase 5 (Scene Framing)
- M1 Phase 6 (Inventory UI) - use chat commands instead
- M2 Phase 4 (Chat) - use basic text chat
- M4 Phase 3 (Content) - can build post-launch

**Minimum Viable Product** (MVP):
- M0: 3 weeks
- M1 Phases 1-4: 7 weeks
- M2 Phases 1-3: 4 weeks
- M3 Phases 1-4: 4 weeks
- M4 Phases 1, 2, 4: 3 weeks
**MVP Total**: 21 weeks (~5 months)

---

## Team of 3 (Parallel Workstreams)

### Developer Assignments

#### **Developer 1: Backend Lead**
```
Week 1-3:   M0 Phase 1-2 (Engine + Types)
Week 4-7:   M1 Phase 1-2 (Agent + Interrupts)
Week 8-11:  M1 Phase 4 (Engine Flows)
Week 12-15: M2 Phase 1-2 (Phone + Sync)
Week 16-19: M3 Phase 1-2 (SQLite + Agents)
Week 20-23: M3 Phase 3-4 (Electron + Build)
```

#### **Developer 2: Frontend Lead**
```
Week 1-3:   M0 Phase 3 (Icon System)
Week 4-5:   M1 Phase 3 (Image Integration)
Week 6-9:   M1 Phase 6 (Inventory UI)
Week 10-11: M1 Phase 5 (Scene Framing)
Week 12-13: M2 Phase 3 (QR Code)
Week 14-15: M2 Phase 4 (Chat)
Week 16-18: M4 Phase 2 (Marketing Pages)
Week 19-21: M4 Phase 1 (Demo)
```

#### **Developer 3: Full-Stack / DevOps**
```
Week 1-3:   Documentation, testing setup
Week 4-7:   Integration testing, playtest feedback
Week 8-11:  WebSocket infrastructure, performance
Week 12-15: Multiplayer testing, load testing
Week 16-21: M3 Phase 5 (Licensing)
Week 22-25: M4 Phase 4 (Launch Prep)
Ongoing:    M4 Phase 3 (Content)
```

**Team Total**: 21-23 weeks (~5.5 months)

---

## Team of 5+ (Maximum Parallelization)

### Role-Based Workstreams

#### **Workstream A: Engine & Agent** (Backend Heavy)
**Owner**: Senior Backend Engineer
**Duration**: 11 weeks sequential
```
M0 Phase 1-2: Engine + Types (3 weeks)
M1 Phase 1-2: Agent + Interrupts (4 weeks)
M1 Phase 4: Engine Flows (2 weeks)
M2 Phase 2: Dual Screen Sync (1 week)
M3 Phase 2: In-Process Agents (1 week)
```

#### **Workstream B: UI & Design** (Frontend Heavy)
**Owner**: Senior Frontend Engineer
**Duration**: 8 weeks parallel
```
M0 Phase 3: Icon System (1 week)
M1 Phase 3: Image Integration (1 week)
M1 Phase 5: Scene Framing (1 week)
M1 Phase 6: Inventory UI (2 weeks)
M2 Phase 1: Phone View (2 weeks)
M2 Phase 3: QR Code (1 week)
```

#### **Workstream C: Desktop & Infrastructure** (DevOps Heavy)
**Owner**: DevOps Engineer
**Duration**: 6 weeks sequential (starts after M1)
```
M3 Phase 1: SQLite Migration (1 week)
M3 Phase 3: Electron Shell (1 week)
M3 Phase 4: Build Pipeline (1 week)
M3 Phase 5: Licensing (ongoing)
M4 Phase 4: Launch Prep (1 week)
```

#### **Workstream D: Content & Marketing**
**Owner**: Designer + Copywriter
**Duration**: Ongoing parallel
```
M4 Phase 1: Demo Experience (1 week)
M4 Phase 2: Marketing Pages (1 week)
M4 Phase 3: Content Creation (ongoing)
```

#### **Workstream E: QA & Integration**
**Owner**: QA Engineer
**Duration**: Ongoing parallel
```
Testing: All milestones
Integration: Continuous
Performance: M1, M2
Security: M3
Launch: M4
```

**Large Team Total**: 16-18 weeks (~4 months)

---

## Gantt Chart (Team of 3)

```
Week  Dev 1 (Backend)        Dev 2 (Frontend)       Dev 3 (Full-Stack)
────────────────────────────────────────────────────────────────────────
1-2   M0.1 Engine            M0.3 Icons             Docs/Setup
3     M0.2 Types             M0.3 Icons (cont)      Docs/Setup
4-5   M1.1 Agent Stage       M1.3 Image Gen         Testing
6-7   M1.2 Interrupts        M1.6 Inventory UI      Testing
8-10  M1.4 Engine Flows      M1.6 Inventory (cont)  WebSocket
11    M1.4 Engine Flows      M1.5 Scene Framing     WebSocket
12-13 M2.1 Phone View        M2.3 QR Code           Multiplayer Test
14    M2.2 Dual Screen       M2.4 Chat              Load Testing
15    M2.2 Dual Screen       M2.4 Chat (cont)       Load Testing
16-17 M3.1 SQLite            M4.2 Marketing         M3.5 Licensing
18-19 M3.2 Agents            M4.2 Marketing (cont)  M3.5 Licensing
20-21 M3.3 Electron          M4.1 Demo              M3.5 Licensing
22    M3.4 Build Pipeline    M4.1 Demo (cont)       M4.4 Launch Prep
23    M3.4 Build (cont)      Polish                 M4.4 Launch Prep
──────────────────────────────────────────────────────────────────────
      LAUNCH WEEK
```

---

## Dependency Matrix

| Phase | Blocks | Can Parallelize With |
|-------|--------|---------------------|
| **M0.1** | ALL | M0.3 |
| **M0.2** | ALL | M0.3 |
| **M0.3** | - | M0.1, M0.2 |
| **M1.1** | M1.2, M1.4 | M1.3, M1.5, M1.6 |
| **M1.2** | M1.4 | M1.3, M1.5, M1.6 |
| **M1.3** | - | M1.1, M1.2, M1.4, M1.5, M1.6 |
| **M1.4** | - | M1.3, M1.5, M1.6 |
| **M1.5** | - | M1.1, M1.2, M1.3, M1.4, M1.6 |
| **M1.6** | - | M1.1, M1.2, M1.3, M1.4, M1.5 |
| **M2.1** | M2.2, M2.3, M2.4 | - |
| **M2.2** | M2.3 | M2.4 |
| **M2.3** | - | M2.4 |
| **M2.4** | - | M2.3 |
| **M3.1** | M3.2, M3.3, M3.4 | M3.5 |
| **M3.2** | M3.3, M3.4 | M3.5 |
| **M3.3** | M3.4 | M3.5 |
| **M3.4** | - | M3.5 |
| **M3.5** | - | M3.1, M3.2, M3.3, M3.4, M4.1, M4.2, M4.3 |
| **M4.1** | - | M4.2, M4.3, M4.4 |
| **M4.2** | - | M4.1, M4.3, M4.4 |
| **M4.3** | - | M4.1, M4.2, M4.4 |
| **M4.4** | - | M4.1, M4.2, M4.3 |

**Key**:
- **Blocks**: Phases that cannot start until this one completes
- **Can Parallelize With**: Phases that can run simultaneously

---

## Communication Patterns

### Daily Standup (15 min)

**Format**:
```
Dev 1: Working on M1.1 agent stage control
       Completed: set_stage tool
       Today: Stage transition events
       Blocker: None

Dev 2: Working on M1.3 image integration
       Completed: generate_scene_image tool
       Today: MediaStage component
       Blocker: Waiting for image gen API key

Dev 3: Working on integration tests
       Completed: Test harness setup
       Today: Interrupt pattern tests
       Blocker: None

Action Items:
- Dev 1: Get image gen API key for Dev 2
- Dev 2: Review Dev 1's PR #123
```

### Weekly Planning (30 min)

**Agenda**:
1. Review previous week's completed phases
2. Identify blockers and dependencies
3. Assign upcoming phases to developers
4. Update Gantt chart
5. Risk assessment

### Milestone Demos (1 hour)

**Schedule**: End of each milestone (M0, M1, M2, M3, M4)

**Format**:
1. Live demo of completed features
2. Playtest session (15 min)
3. Retrospective (what went well, what didn't)
4. Planning for next milestone

---

## Handoff Protocol

When completing a phase that unblocks others:

1. **Mark phase complete** in project board
2. **Update README** with completion date
3. **Notify dependent developers** in team chat
4. **Merge PR** if applicable
5. **Update documentation** if API changed
6. **Demo the feature** in next standup

---

## Bottleneck Identification

### Red Flags

🚨 **Critical Bottlenecks** (stop and fix immediately):
- M0 Phase 1 taking >2 weeks → all downstream work blocked
- M1 Phase 1 broken → no solo mode possible
- M3 Phase 1-2 broken → no desktop app

⚠️ **Warning Signs** (adjust plan):
- Dev waiting >2 days for dependency → reassign to parallel work
- Phase 50% over estimate → re-scope or add resources
- Critical path phase slipping → escalate immediately

✅ **Healthy Indicators**:
- Parallel phases progressing independently
- Dependencies resolved before blocker hits
- Handoffs happen on schedule

---

## Resource Reallocation

If a workstream falls behind:

**Example**: M1 Phase 1 (Agent Stage Control) taking 3 weeks instead of 2

**Options**:
1. **Pull from parallel work**: Move Dev 2 from M1.6 to help with M1.1
2. **Defer non-critical**: Push M1.6 (Inventory UI) to post-launch
3. **Extend timeline**: Accept 1-week slip for all downstream work
4. **Reduce scope**: Cut features from M1.1 to ship faster

**Decision Matrix**:
| Factor | Weight | Pull Dev 2 | Defer M1.6 | Extend Timeline | Reduce Scope |
|--------|--------|------------|------------|-----------------|--------------|
| Launch Date | 40% | ✅ +2 | ✅ +2 | ❌ -2 | ✅ +1 |
| Team Morale | 30% | ❌ -1 | ✅ +1 | ✅ +0 | ❌ -2 |
| Quality | 30% | ✅ +1 | ✅ +0 | ✅ +2 | ❌ -2 |
| **Total** | | **+1** | **+3** | **-1** | **-3** |

**Decision**: Defer M1.6 (highest score)

---

## Appendix: Phase Duration Estimates

| Phase | Optimistic | Realistic | Pessimistic | Confidence |
|-------|------------|-----------|-------------|------------|
| M0.1 | 1 week | 1.5 weeks | 3 weeks | Medium |
| M0.2 | 2 days | 0.5 weeks | 1 week | High |
| M0.3 | 3 days | 1 week | 2 weeks | High |
| M1.1 | 1 week | 2 weeks | 4 weeks | Low |
| M1.2 | 1 week | 2 weeks | 3 weeks | Medium |
| M1.3 | 3 days | 1 week | 2 weeks | High |
| M1.4 | 1 week | 2 weeks | 3 weeks | Medium |
| M1.5 | 3 days | 1 week | 2 weeks | High |
| M1.6 | 1 week | 2 weeks | 3 weeks | Medium |
| M2.1 | 1 week | 2 weeks | 4 weeks | Low |
| M2.2 | 3 days | 1 week | 2 weeks | Medium |
| M2.3 | 3 days | 1 week | 2 weeks | High |
| M2.4 | 3 days | 1 week | 2 weeks | Medium |
| M3.1-4 | 2 weeks | 4 weeks | 6 weeks | Medium |
| M3.5 | Ongoing | Ongoing | Ongoing | Low |
| M4.1-4 | 1 week | 2 weeks | 3 weeks | Medium |

**Use realistic estimates for planning**, pessimistic for risk assessment.

---

**Last Updated**: 2026-02-04
**Update Frequency**: Weekly during active development
