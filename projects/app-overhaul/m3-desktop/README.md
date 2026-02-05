# M3: Desktop Distribution

**Status**: ⏳ Pending M1 + M2 completion
**Duration**: 3-4 weeks
**Dependencies**: M1 and M2 must be complete
**Parallel Work**: Phases must run sequentially

---

## Overview

M3 packages MythxEngine as an Electron desktop application with offline play, SQLite persistence, and licensing integration. This is the **commercial product** that users purchase and download.

**Reference**: `projects/one-click-install/` (detailed implementation plan)

### Success Metric

**Definition of Done**: A user downloads the installer, installs on a fresh machine, launches offline, plays a full session, and the license validates correctly.

---

## Phases

| Phase | File | Duration | Reference | Sequential Dependency |
|-------|------|----------|-----------|----------------------|
| 1 | [phase-1-sqlite-migration.md](./phase-1-sqlite-migration.md) | 1 week | `one-click-install/phase-1-sqlite-migration.md` | M1+M2 complete |
| 2 | [phase-2-in-process-agents.md](./phase-2-in-process-agents.md) | 1 week | `one-click-install/phase-2-in-process-agents.md` | Phase 1 |
| 3 | [phase-3-electron-shell.md](./phase-3-electron-shell.md) | 1 week | `one-click-install/phase-3-electron-shell.md` | Phase 2 |
| 4 | [phase-4-build-pipeline.md](./phase-4-build-pipeline.md) | 1 week | `one-click-install/phase-4-build-pipeline.md` | Phase 3 |
| 5 | [phase-5-licensing.md](./phase-5-licensing.md) | Ongoing | `one-click-install/phase-5-licensing.md` | Phase 4 |

**Critical Path**: Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5

---

## Architecture Transformation

### Before M3 (Cloud/Dev)
```
Browser → Next.js → MongoDB
             ↓
        LangGraph CLI (port 8123)
        + Redis/Postgres
```

### After M3 (Desktop)
```
Electron Shell
  ↓
  BrowserWindow (localhost:PORT)
  ↓
  Next.js Standalone Server
  ├── PayloadCMS → SQLite (local file)
  ├── Agent Graphs (in-process, no CLI)
  └── API Routes
```

**Key Changes**:
- MongoDB → SQLite (single file)
- LangGraph CLI → Direct agent invocation
- Network required → Fully offline
- Cloud hosted → Self-hosted

---

## Key Features

### SQLite Migration (Phase 1)
- File-based persistence (~/.mythxengine/data/)
- PayloadCMS SQLite adapter
- Migration scripts for dev data
- Zero network dependency

### In-Process Agents (Phase 2)
- Direct StateGraph invocation
- MemorySaver checkpointer (no Redis)
- No Python runtime needed
- Faster response times

### Electron Shell (Phase 3)
- Desktop wrapper around Next.js
- Dynamic port selection
- Menu bar controls
- Window state persistence

### Build Pipeline (Phase 4)
- electron-builder setup
- DMG/EXE/AppImage outputs
- Code signing (Mac/Windows)
- Auto-updater (GitHub releases)

### Licensing (Phase 5)
- Keygen.sh integration
- Machine limit enforcement
- Offline validation (7-day window)
- Tier system (Adventurer/Party/Guild)

---

## Success Criteria

M3 is **complete** when:

- [ ] Desktop app installs on fresh macOS machine
- [ ] Desktop app installs on fresh Windows machine
- [ ] Desktop app installs on fresh Linux machine
- [ ] Session persists across app restarts
- [ ] Offline mode works (no internet for 7 days)
- [ ] License validation prevents unauthorized use
- [ ] Auto-updates work from GitHub releases
- [ ] Bundle size <250MB

---

## Licensing Tiers (from PRD)

| Tier | Price | Machines | Features |
|------|-------|----------|----------|
| **Adventurer** | $19 | 1 | Solo mode, 3 world slots |
| **Party Pack** | $39 | 3 | +Multiplayer, unlimited worlds |
| **Guild Master** | $79 | 10 | +Priority support, beta access |

---

## Outputs for M4

M3 provides these foundations for M4 (Launch):

- ✅ Installable desktop app
- ✅ Licensing infrastructure
- ✅ Auto-update pipeline
- ✅ Offline capability proven
- ✅ Commercial product ready

---

## Estimated Bundle Size

| Component | Size |
|-----------|------|
| Electron runtime | ~90 MB |
| Next.js standalone | ~43 MB |
| Node modules (prod) | ~50 MB |
| Static assets | ~18 MB |
| **Total** | **~200 MB** |

---

**Next Milestone**: [M4: Polish & Launch](../m4-polish/README.md)
