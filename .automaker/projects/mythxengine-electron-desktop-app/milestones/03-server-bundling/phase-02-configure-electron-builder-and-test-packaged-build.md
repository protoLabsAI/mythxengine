# Phase 2: Configure electron-builder and test packaged build

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Add electron-builder configuration to apps/desktop/package.json. Configure: appId (ai.protolabs.mythxengine), productName (MythxEngine), files (dist/, dist-electron/), extraResources (server-bundle/ mapped to resources/server). Platform targets: macOS (dmg + zip, x64 + arm64), Windows (nsis, x64), Linux (AppImage + deb). Add build:desktop script that runs prepare-server.mjs then vite build then electron-builder. Test unpacked build locally with --dir flag to verify server spawning works before creating installers.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/package.json`
- [ ] `apps/desktop/src/main.ts`

### Verification

- [ ] electron-builder config in package.json is valid
- [ ] pnpm build:desktop:dir produces unpacked app
- [ ] Unpacked app launches without errors
- [ ] Next.js server starts inside packaged app
- [ ] App loads correctly at localhost:{port}
- [ ] App quits cleanly (no orphan processes)
- [ ] extraResources correctly contains server-bundle

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 2 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 3
