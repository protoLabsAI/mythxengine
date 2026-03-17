# Phase 1: Scaffold apps/desktop package with Electron + Vite

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create apps/desktop directory with package.json, vite.config.mts, tsconfig.json, and index.html. Install electron@39, vite-plugin-electron@0.29, vite-plugin-electron-renderer, electron-builder. Configure vite.config.mts following AVA's pattern: electron plugin with main entry at src/main.ts and preload at src/preload.ts, output to dist-electron/. Add desktop to pnpm-workspace.yaml. Add dev:desktop and build:desktop scripts.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/package.json`
- [ ] `apps/desktop/vite.config.mts`
- [ ] `apps/desktop/tsconfig.json`
- [ ] `apps/desktop/index.html`
- [ ] `apps/desktop/src/renderer.ts`
- [ ] `pnpm-workspace.yaml`

### Verification

- [ ] apps/desktop package exists in pnpm workspace
- [ ] pnpm install succeeds
- [ ] vite.config.mts compiles without errors
- [ ] Electron version 39.x installed
- [ ] vite-plugin-electron configured with main + preload entries

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 1 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 2
