# Phase 1: App icon, loading screen, and window chrome

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create app icons (1024x1024 PNG → icns/ico/png via electron-builder icon generation). Add a loading screen shown while the Next.js server starts (simple HTML with pixel-art style matching GlyphKit, animated dots, MythxEngine branding). Configure BrowserWindow options: minWidth/minHeight, title bar style, traffic lights position (macOS), vibrancy. Set window title to MythxEngine. Handle window bounds persistence (save/restore last position/size to userData).

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/src/main.ts`
- [ ] `apps/desktop/src/loading.html`
- [ ] `apps/desktop/public/icon.png`
- [ ] `apps/desktop/public/icon.icns`
- [ ] `apps/desktop/public/icon.ico`

### Verification

- [ ] App has custom icon in dock/taskbar
- [ ] Loading screen shown while server starts
- [ ] Loading screen dismissed when app is ready
- [ ] Window bounds persist between launches
- [ ] Window title shows MythxEngine
- [ ] Minimum window size enforced (1024x768)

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
