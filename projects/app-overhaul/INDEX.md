# App Overhaul Project Index

**Created**: 2026-02-04
**Purpose**: Complete project structure consolidation
**Status**: Planning complete, ready for implementation

---

## What We Created

This project consolidates **7 scattered planning documents** into a single source of truth with clear dependencies, workstreams, and parallel vs sequential work identification.

---

## File Inventory

### 📋 Master Planning Docs (Read These First)

| File                                           | Purpose                                          | Audience              |
| ---------------------------------------------- | ------------------------------------------------ | --------------------- |
| **[README.md](./README.md)**                   | Master roadmap, dependency graph, 5 milestones   | Everyone - START HERE |
| **[GETTING-STARTED.md](./GETTING-STARTED.md)** | New contributor guide, how to use this structure | New team members      |
| **[WORKSTREAMS.md](./WORKSTREAMS.md)**         | Parallel work coordination, team assignments     | PM, Team Leads        |
| **INDEX.md**                                   | This file - project inventory                    | Reference             |

---

### 🏗️ Milestone Directories

Each milestone has a README and phase files:

#### M0: Foundation (CRITICAL - BLOCKS EVERYTHING)

- **[m0-foundation/README.md](./m0-foundation/README.md)** - Overview, success criteria
- [phase-1-engine-overhaul.md](./m0-foundation/phase-1-engine-overhaul.md) - FitD mechanics (1.5 weeks)
- [phase-2-type-system.md](./m0-foundation/phase-2-type-system.md) - TypeScript types (0.5 weeks)
- [phase-3-icon-system.md](./m0-foundation/phase-3-icon-system.md) - Design system (1 week, parallel)

**Duration**: 2-3 weeks
**Status**: 🔴 Not started - CRITICAL PATH

---

#### M1: Core Experience

- **[m1-core-experience/README.md](./m1-core-experience/README.md)** - Solo mode overview
- [phase-1-agent-stage-control.md](./m1-core-experience/phase-1-agent-stage-control.md) - _(Stub - needs creation)_
- [phase-2-multiplayer-interrupts.md](./m1-core-experience/phase-2-multiplayer-interrupts.md) - _(Stub - needs creation)_
- [phase-3-image-integration.md](./m1-core-experience/phase-3-image-integration.md) - _(Stub - needs creation)_
- [phase-4-engine-flows.md](./m1-core-experience/phase-4-engine-flows.md) - _(Stub - needs creation)_
- [phase-5-scene-framing.md](./m1-core-experience/phase-5-scene-framing.md) - _(Stub - needs creation)_
- [phase-6-inventory-ui.md](./m1-core-experience/phase-6-inventory-ui.md) - _(Stub - needs creation)_

**Duration**: 4-6 weeks
**Status**: ⏳ Pending M0 completion

---

#### M2: Multiplayer

- **[m2-multiplayer/README.md](./m2-multiplayer/README.md)** - Jackbox-style overview
- [phase-1-phone-view.md](./m2-multiplayer/phase-1-phone-view.md) - _(Stub - needs creation)_
- [phase-2-dual-screen-sync.md](./m2-multiplayer/phase-2-dual-screen-sync.md) - _(Stub - needs creation)_
- [phase-3-qr-code-sharing.md](./m2-multiplayer/phase-3-qr-code-sharing.md) - _(Stub - needs creation)_
- [phase-4-chat-system.md](./m2-multiplayer/phase-4-chat-system.md) - _(Stub - needs creation)_

**Duration**: 3-4 weeks
**Status**: ⏳ Pending M1 completion

---

#### M3: Desktop Distribution

- [phase-5-licensing.md](./m3-desktop/phase-5-licensing.md) - _(Stub - reference `projects/one-click-install/phase-5`)_

**Duration**: 3-4 weeks
**Status**: ⏳ Pending M1+M2 completion

---

#### M4: Polish & Launch

- **[m4-polish/README.md](./m4-polish/README.md)** - Launch overview
- [phase-1-demo-experience.md](./m4-polish/phase-1-demo-experience.md) - _(Stub - needs creation)_
- [phase-2-marketing-pages.md](./m4-polish/phase-2-marketing-pages.md) - _(Stub - needs creation)_
- [phase-3-content-creation.md](./m4-polish/phase-3-content-creation.md) - _(Stub - needs creation)_
- [phase-4-launch-prep.md](./m4-polish/phase-4-launch-prep.md) - _(Stub - needs creation)_

**Duration**: 2-3 weeks
**Status**: ⏳ Pending M3 completion

---

## Project Metrics

### Total Files Created

- **11 markdown files** across 4 milestone directories
- **3 detailed phase files** (M0 Phases 1-3)
- **5 milestone READMEs**
- **3 master planning docs**

### Estimated Timeline

- **Solo Developer**: 21-25 weeks (~5-6 months)
- **Team of 3**: 21-23 weeks (~5.5 months)
- **Team of 5+**: 16-18 weeks (~4 months)

### Coverage

- ✅ **M0 fully detailed** - ready to start implementation
- ⏳ **M1-M4 outlined** - phase stubs need expansion
- ✅ **Dependencies mapped** - critical path clear
- ✅ **Workstreams identified** - parallel work possible

---

## Consolidated Projects

This structure **replaces** the following scattered documents:

| Old Location                           | Status        | Action                           |
| -------------------------------------- | ------------- | -------------------------------- |
| `docs/dev/app-overhaul-prd.md`         | Vision doc    | ✅ Merged into milestones        |
| `projects/engine-overhaul/`            | Detailed plan | ✅ Became M0 Phase 1             |
| `projects/web-app-architecture/`       | In progress   | ✅ Referenced in M1              |
| `projects/frontend-ui-patterns/`       | Partial       | ⚠️ Mark as superseded            |
| `projects/unified-inventory-system.md` | Backend done  | ✅ Became M1 Phase 6             |
| `projects/one-click-install/`          | Designed      | ✅ Referenced in M3              |
| `projects/loot-reveal-system/`         | Design only   | ⏳ Deferred to M4 or post-launch |
| `projects/ia-screens-plan.md`          | Reference     | ✅ Merged into M1-M2             |

**Action Items**:

- [ ] Add "SUPERSEDED - See `projects/app-overhaul/`" notice to old project READMEs
- [ ] Update links in `CLAUDE.md` to point to new structure
- [ ] Archive old projects (move to `projects/archive/`?)

---

## Next Steps

### Immediate (This Week)

1. **Review this structure** with team
2. **Expand M1-M4 phase stubs** into full specifications (copy M0 phase format)
3. **Assign owners** to milestones/phases
4. **Start M0 Phase 1** (Engine Overhaul) - CRITICAL PATH

### Short-Term (This Month)

1. **Complete M0** (2-3 weeks)
2. **Begin M1 Phase 1** (Agent Stage Control)
3. **Weekly status updates** to master README
4. **Playtest M0 outputs** before moving to M1

### Long-Term (This Quarter)

1. **Complete M1** (Solo mode playable)
2. **Begin M2** (Multiplayer)
3. **Plan M3** (Desktop packaging)
4. **Prepare M4** (Launch materials)

---

## How to Expand Phase Stubs

When creating detailed phase files for M1-M4, follow this template (from M0):

````markdown
# MX Phase Y: Title

**Duration**: X weeks
**Owner**: Role
**Dependencies**: Prerequisites
**Parallel Work**: What can run simultaneously

## Overview

[2-3 paragraphs explaining the phase]

## Sub-Phases (if applicable)

[Break into smaller chunks with durations]

## Tasks

- [ ] Specific, actionable checklist items
- [ ] With file paths and concrete deliverables
- [ ] Organized by sub-phase

## Deliverables

[What artifacts this phase produces]

## Verification Commands

```bash
# How to verify completion
pnpm test
pnpm build
```
````

## Common Issues & Fixes

[Anticipated problems with solutions]

## Handoff Checklist

[What to do before marking complete]

## Reference

[External docs, source material]

```

**Example**: See `m0-foundation/phase-1-engine-overhaul.md` for reference.

---

## Dependency Visualization

```

             M0 (Foundation)
                   │
        ┌──────────┼──────────┐
        │          │          │
     Phase 1    Phase 2    Phase 3
     Engine     Types      Icons
        │          │          │
        └──────────┴──────────┘
                   │
            M0 COMPLETE ✅
                   │
        ┌──────────┴──────────┬──────────┬──────────┐
        ▼                     ▼          ▼          ▼
     M1.1                  M1.3       M1.5       M1.6
     Agent                 Image      Scene      Inventory
        │                     │          │          │
        ▼                     │          │          │
     M1.2                     │          │          │
     Interrupts               │          │          │
        │                     │          │          │
        ▼                     │          │          │
     M1.4                     │          │          │
     Flows                    │          │          │
        │                     │          │          │
        └─────────────────────┴──────────┴──────────┘
                          │
                   M1 COMPLETE ✅
                          │
                   [M2 → M3 → M4]

```

**Critical Path** (red line):
M0.1 → M0.2 → M1.1 → M1.2 → M1.4 → M2.1 → M2.2 → M2.3 → M3.1 → M3.2 → M3.3 → M3.4 → M4

**Total Critical Path Duration**: ~18-20 weeks

---

## Success Criteria (Overall Project)

The app overhaul is **complete** when:

### Technical
- [ ] Desktop app installs on macOS, Windows, Linux
- [ ] Solo mode playable end-to-end offline
- [ ] Multiplayer mode works with 3+ players
- [ ] License validation functional
- [ ] Auto-updates working
- [ ] No P0/P1 bugs

### User Experience
- [ ] New player completes 30-min solo session
- [ ] Demo converts visitors >15%
- [ ] Session completion rate >70%
- [ ] Player return rate >40% (7 days)
- [ ] Multiplayer start success >90%

### Business
- [ ] Pricing tiers configured
- [ ] Payment provider integrated
- [ ] Download links live
- [ ] Marketing site launched
- [ ] Legal docs approved

---

## Contact & Support

**Project Lead**: [Name]
**Slack/Discord**: #app-overhaul
**GitHub**: [repo-url]/projects/app-overhaul
**Meetings**: Weekly status, Friday 2pm

---

**Last Updated**: 2026-02-04
**Next Review**: After M0 completion
```
