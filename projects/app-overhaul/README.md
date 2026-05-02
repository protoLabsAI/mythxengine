# MythxEngine App Overhaul - Master Roadmap

**Version**: 1.0
**Date**: 2026-02-04
**Status**: Active
**Owner**: KJ

---

## Purpose

This is the **single source of truth** for MythxEngine's transformation from RPG MCP platform to a 16-bit retro storytelling desktop application. All other project plans are either archived or consolidated here.

## Quick Navigation

| Milestone                    | Path                                            | Status      | Duration  | Dependencies      |
| ---------------------------- | ----------------------------------------------- | ----------- | --------- | ----------------- |
| **M0: Foundation**           | [./m0-foundation/](./m0-foundation/)            | 🔴 Critical | 2-3 weeks | None - START HERE |
| **M1: Core Experience**      | [./m1-core-experience/](./m1-core-experience/)  | ⏳ Pending  | 4-6 weeks | M0 complete       |
| **M2: Multiplayer**          | [./m2-multiplayer/](./m2-multiplayer/)          | ⏳ Pending  | 3-4 weeks | M1 complete       |
| **M3: Desktop Distribution** | _retired_ — desktop shipped via Tauri (PR #214) | ✅ Done     | n/a       | n/a               |
| **M4: Polish & Launch**      | [./m4-polish/](./m4-polish/)                    | ⏳ Pending  | 2-3 weeks | M3 complete       |

**Total Estimated Duration**: 14-20 weeks (3.5-5 months)

---

## Dependency Graph

```
                    START
                      │
                      ▼
        ┌─────────────────────────────┐
        │  M0: FOUNDATION (CRITICAL)  │  ← BLOCKING everything
        │  • Engine overhaul          │
        │  • Core types               │
        │  • Design system complete   │
        └─────────────┬───────────────┘
                      │
                      ▼
        ┌─────────────────────────────┐
        │  M1: CORE EXPERIENCE        │
        │  ┌─────────────────────┐    │
        │  │ Solo Mode (Agent)   │    │  ← Can work in parallel
        │  └─────────────────────┘    │
        │  ┌─────────────────────┐    │
        │  │ Image Integration   │    │  ← Can work in parallel
        │  └─────────────────────┘    │
        │  ┌─────────────────────┐    │
        │  │ Inventory UI        │    │  ← Can work in parallel
        │  └─────────────────────┘    │
        └─────────────┬───────────────┘
                      │
                      ▼
        ┌─────────────────────────────┐
        │  M2: MULTIPLAYER            │
        │  ┌─────────────────────┐    │
        │  │ Phone View          │    │  ← Sequential dependency
        │  └──────────┬──────────┘    │
        │             ▼                │
        │  ┌─────────────────────┐    │
        │  │ QR Code Sharing     │    │
        │  └─────────────────────┘    │
        └─────────────┬───────────────┘
                      │
                      ▼
        ┌─────────────────────────────┐
        │  M3: DESKTOP DISTRIBUTION   │
        │  • SQLite migration         │
        │  • Electron wrapper         │
        │  • Build pipeline           │
        │  • Licensing integration    │
        └─────────────┬───────────────┘
                      │
                      ▼
        ┌─────────────────────────────┐
        │  M4: POLISH & LAUNCH        │
        │  • Demo experience          │
        │  • Marketing pages          │
        │  • Content & docs           │
        │  • Launch prep              │
        └─────────────────────────────┘
                      │
                      ▼
                   LAUNCH
```

---

## Workstream Organization

### Parallel Workstreams (After M0)

These can be developed simultaneously by different team members:

| Workstream                | Owner          | Milestones   | Can Start After |
| ------------------------- | -------------- | ------------ | --------------- |
| **Agent & Stage Control** | Backend Lead   | M1 Phase 1-2 | M0              |
| **Visual Components**     | Frontend Lead  | M1 Phase 3-4 | M0              |
| **Image Generation**      | ML/Integration | M1 Phase 5   | M0              |
| **Inventory System**      | Feature Dev    | M1 Phase 6   | M0              |
| **Multiplayer**           | Full-stack     | M2           | M1              |
| **Desktop Packaging**     | DevOps         | M3           | M1              |

### Sequential Dependencies

These MUST happen in order:

```
M0 → M1 → M2 → M3 → M4
 ↓
 Engine Overhaul BLOCKS all agent/UI work

M1 → M2
 ↓
 Solo mode working BEFORE multiplayer

M2 → M3
 ↓
 Dual-screen working BEFORE desktop packaging
```

---

## Milestone Breakdown

### M0: Foundation (CRITICAL - 2-3 weeks)

**Blocking Reason**: All subsequent work depends on engine mechanics and design system

**Phases**:

1. **Engine Overhaul** - FitD mechanics (outcomes, stress, position/effect)
2. **Type System** - Complete TypeScript definitions
3. **Icon System** - Finish GlyphKit design system

**Outputs**:

- ✅ Three-tier outcome system working
- ✅ Stress mechanics (push, resist, flashback)
- ✅ Position/Effect framing
- ✅ GM Move suggestions
- ✅ All 280+ components have proper icons
- ✅ No design system gaps

**Why Critical**: Frontend can't build UI for mechanics that don't exist yet

---

### M1: Core Experience (4-6 weeks)

**Goal**: Solo mode with AI GM + AI party members fully playable

**Parallel Phases** (can run simultaneously):

1. **Agent-Driven Stage Control** (2 weeks) - Agent emits stage transitions
2. **Multi-Player Interrupts** (2 weeks) - AI party auto-responds
3. **Image Integration** (1 week) - Scene/portrait generation
4. **Engine-Driven Flows** (2 weeks) - Shop, rest, dialogue stages
5. **Inventory UI** (2 weeks) - Equipment, items, drag-and-drop

**Outputs**:

- ✅ Solo session playable end-to-end without chat
- ✅ AI party members feel like real players
- ✅ Scene images auto-generate
- ✅ Shop/rest/dialogue work via stages
- ✅ Full inventory management

**Critical Path**: Phase 1 → Phase 2 (others can parallelize)

---

### M2: Multiplayer (3-4 weeks)

**Goal**: Jackbox-style couch multiplayer working

**Sequential Phases** (must complete in order):

1. **Phone View** (2 weeks) - Mobile-optimized player interface
2. **Dual-Screen Sync** (1 week) - WebSocket real-time sync
3. **QR Code Sharing** (1 week) - Session join flow
4. **Chat System** (1 week) - Party/GM/whisper channels

**Outputs**:

- ✅ Players join via phone QR scan
- ✅ Phone + TV dual-screen working
- ✅ Real-time sync across devices
- ✅ Chat channels functional

**Why Sequential**: Phone view must exist before dual-screen sync

---

### M3: Desktop Distribution (3-4 weeks)

**Goal**: Electron app with offline play and licensing

**Phases** (retired — desktop shipped via Tauri, PR #214):

1. **SQLite Migration** (1 week) - File-based persistence
2. **In-Process Agents** (1 week) - No external LangGraph CLI
3. **Electron Shell** (1 week) - Desktop wrapper
4. **Build Pipeline** (1 week) - Installers for mac/win/linux
5. **Licensing** (ongoing) - Keygen.sh integration

**Outputs**:

- ✅ Desktop app launches offline
- ✅ Installers for all platforms
- ✅ License validation working
- ✅ Auto-updates configured

**Critical Path**: Phase 1 → Phase 2 → Phase 3 → Phase 4

---

### M4: Polish & Launch (2-3 weeks)

**Goal**: Public launch ready

**Parallel Phases**:

1. **Demo Experience** (1 week) - "The Dragon's Hoard" prebuilt world
2. **Marketing Pages** (1 week) - Landing, pricing, docs
3. **Content Creation** (ongoing) - Blog, tutorials, showcase
4. **Launch Prep** (1 week) - Analytics, support, legal

**Outputs**:

- ✅ Demo playable on our servers
- ✅ Marketing site live
- ✅ Docs complete
- ✅ Launch checklist complete

---

## Project Consolidation Map

This roadmap **consolidates** the following scattered projects:

| Old Project                            | Status       | Consolidation                        |
| -------------------------------------- | ------------ | ------------------------------------ |
| `docs/dev/app-overhaul-prd.md`         | Vision doc   | → M0-M4 phases                       |
| `projects/engine-overhaul/`            | Ready        | → M0 Phase 1                         |
| `projects/web-app-architecture/`       | In progress  | → M1 Phases 1-2                      |
| `projects/frontend-ui-patterns/`       | Partial      | → SUPERSEDED by web-app-architecture |
| `projects/unified-inventory-system.md` | Backend done | → M1 Phase 6                         |
| `projects/loot-reveal-system/`         | Designed     | → M4 (optional)                      |
| `projects/ia-screens-plan.md`          | Reference    | → Merged into M1-M2                  |

**Action**: Mark old projects as archived once consolidated here.

---

## Workstream Assignments (Example)

If you have multiple developers:

| Developer | Primary Workstream | Milestones                | Starting |
| --------- | ------------------ | ------------------------- | -------- |
| **Dev 1** | Engine + Agent     | M0 Phase 1, M1 Phases 1-2 | NOW      |
| **Dev 2** | Frontend + Design  | M0 Phase 3, M1 Phases 3-4 | NOW      |
| **Dev 3** | Features           | M1 Phases 5-6             | After M0 |
| **Dev 4** | Multiplayer        | M2 all phases             | After M1 |
| **Dev 5** | Desktop + DevOps   | M3 all phases             | After M1 |

**Solo developer**: Follow critical path sequentially, defer parallel streams.

---

## Critical Path (Solo Developer)

If working alone, this is the **minimum viable sequence**:

```
Week 1-2:   M0 Phase 1 (Engine Overhaul) - BLOCKING
Week 3:     M0 Phase 3 (Icon System)
Week 4-5:   M1 Phase 1 (Agent Stage Control)
Week 6-7:   M1 Phase 2 (Interrupts + AI Party)
Week 8:     M1 Phase 3 (Image Integration)
Week 9-10:  M1 Phase 4 (Engine Flows)
Week 11-12: M2 Phase 1 (Phone View)
Week 13:    M2 Phase 2-3 (Dual Screen + QR)
Week 14-15: M3 Phase 1-2 (SQLite + Agents)
Week 16-17: M3 Phase 3-4 (Electron + Build)
Week 18-19: M4 Phase 1-2 (Demo + Marketing)
Week 20:    Launch
```

**Deferred** (nice-to-haves):

- M1 Phase 6 (Inventory UI) - use chat commands instead
- M2 Phase 4 (Chat System) - use basic text chat
- M4 Phase 3 (Content) - can be post-launch

---

## Risk Matrix

| Risk                                       | Impact    | Mitigation                                   | Milestone |
| ------------------------------------------ | --------- | -------------------------------------------- | --------- |
| Engine overhaul takes longer than expected | 🔴 HIGH   | Break into smaller phases, prioritize core   | M0        |
| AI agent latency too high for multiplayer  | 🟡 MEDIUM | Use Haiku for AI players, implement timeouts | M1-M2     |
| WebSocket sync conflicts                   | 🟡 MEDIUM | Event sourcing, conflict resolution          | M2        |
| Electron bundle size too large             | 🟢 LOW    | Lazy loading, code splitting                 | M3        |
| Demo world not compelling enough           | 🟡 MEDIUM | Playtest early, iterate                      | M4        |

---

## Success Criteria

### M0 Complete When:

- [ ] All 4 stress tools work (push, resist, flashback, recover)
- [ ] `roll_test` returns five-tier outcomes + GM moves
- [ ] `attack` supports graze damage
- [ ] Icon system has zero placeholder emojis
- [ ] `pnpm build && pnpm test` passes

### M1 Complete When:

- [ ] Solo session runs start-to-finish without chat
- [ ] AI party members take actions automatically
- [ ] Scene images appear on location changes
- [ ] Shop/rest stages work via interrupts
- [ ] Player can equip/use items via UI

### M2 Complete When:

- [ ] Phone scans QR, joins session successfully
- [ ] Phone + TV stay in sync during combat
- [ ] Multiple players can play simultaneously
- [ ] Chat channels work (party/gm/whisper)

### M3 Complete When:

- [ ] Desktop app installs on fresh machine
- [ ] Session persists across app restarts
- [ ] Offline mode works (no internet required)
- [ ] License validation prevents piracy

### M4 Complete When:

- [ ] Demo is playable by strangers
- [ ] Landing page converts visitors
- [ ] Docs answer common questions
- [ ] Launch checklist 100% complete

---

## Reporting Structure

### Weekly Status Format

```markdown
## Week N: [Date Range]

### Milestone: MX

### Phase: X

**Completed**:

- [ ] Task 1
- [ ] Task 2

**In Progress**:

- [ ] Task 3 (70% done, blocked by X)

**Blocked**:

- [ ] Task 4 (waiting for Y)

**Next Week**:

- [ ] Task 5
- [ ] Task 6

**Risks**:

- Risk description and mitigation plan
```

---

## Decision Log

| Date       | Decision                                   | Rationale                                           | Impact                     |
| ---------- | ------------------------------------------ | --------------------------------------------------- | -------------------------- |
| 2026-02-04 | Consolidate all projects into app-overhaul | Too many scattered plans, no single source of truth | Clarity, reduced confusion |
| 2026-02-04 | Engine overhaul MUST complete before M1    | UI can't be built for non-existent mechanics        | Blocks M1 start            |
| 2026-02-04 | Inventory UI deferred to M1 Phase 6        | Backend exists, frontend not critical path          | Allows parallel work       |
| TBD        | Stress visibility (private vs public)      | Awaiting design decision                            | Affects M1 Phase 2         |

---

## Open Questions Tracker

| Question                                   | Options                                         | Decision Maker | Blocking   | Target Date |
| ------------------------------------------ | ----------------------------------------------- | -------------- | ---------- | ----------- |
| Should stress be visible to other players? | Private / Count only / Visible                  | Design Lead    | M1 Phase 2 | Week 6      |
| Position/Effect timing?                    | Every roll / On request / Default with override | Game Design    | M1 Phase 1 | Week 4      |
| Outcome display duration?                  | Auto-dismiss / Require ack / Persist            | UX Lead        | M1 Phase 1 | Week 4      |
| Demo world content?                        | Dungeon crawl / Social intrigue / Combat focus  | Creative Lead  | M4 Phase 1 | Week 16     |

---

## Related Documents

- **Vision**: `docs/dev/app-overhaul-prd.md` (original PRD)
- **Reference**: retired — desktop ships via Tauri (PR #214)
- **Reference**: `projects/engine-overhaul/` (mechanics specs)
- **Archived**: `projects/frontend-ui-patterns/` (superseded)
- **Archived**: `projects/ia-screens-plan.md` (merged into this roadmap)

---

## Getting Started

### For New Team Members

1. Read this README top to bottom
2. Review current milestone directory (`./mX-*/`)
3. Check decision log and open questions
4. Ask questions in team chat

### For Implementers

1. **Check dependencies**: Don't start M1 until M0 complete
2. **Follow phase order**: Within milestones, respect sequences
3. **Update status**: Mark phases complete when done
4. **Document decisions**: Add to decision log

### For Project Manager

1. **Weekly check-ins**: Use reporting structure above
2. **Track blockers**: Resolve before they cascade
3. **Monitor risks**: Update mitigation plans
4. **Adjust timeline**: Reality beats estimates every time

---

**Last Updated**: 2026-02-04 by KJ
**Next Review**: Weekly during active development
