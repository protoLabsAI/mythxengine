# Phase 2: GitHub Actions CI for cross-platform builds and documentation

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create .github/workflows/build-desktop.yml that builds the Electron app for macOS (x64 + arm64), Windows (x64), and Linux (x64) on push to main with version tags. Uses electron-builder's GitHub provider for release artifacts. Update README.md with a Download section linking to GitHub Releases. Update CLAUDE.md with Electron build commands and architecture notes. Create apps/desktop/README.md with developer setup instructions.

---

## Tasks

### Files to Create/Modify

- [ ] `.github/workflows/build-desktop.yml`
- [ ] `README.md`
- [ ] `CLAUDE.md`
- [ ] `apps/desktop/README.md`

### Verification

- [ ] GitHub Actions workflow builds on push to version tags (v\*)
- [ ] macOS, Windows, and Linux artifacts uploaded to GitHub Release
- [ ] README.md has Download section with release link
- [ ] CLAUDE.md documents build:desktop commands
- [ ] apps/desktop/README.md covers dev setup and build process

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
