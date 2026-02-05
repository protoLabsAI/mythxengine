# M3 Phase 4: Build Pipeline

**Duration**: 1 week
**Owner**: DevOps Lead
**Dependencies**: Phase 3 complete

---

## Overview

Set up electron-builder pipeline for multi-platform builds and GitHub Releases integration for auto-updates.

---

## Sub-Phases

### Sub-Phase 0: GitHub Actions (2 days)

**Goal**: Automated builds on push/release.

**Files**:
- `.github/workflows/build.yml` - Build trigger
- `.github/workflows/release.yml` - Release automation

**Tasks**:
- [ ] Create workflow for macOS builds
- [ ] Create workflow for Windows builds
- [ ] Create workflow for Linux builds
- [ ] Upload artifacts to GitHub Releases

**Verification**:
```bash
# Push to feature branch
git push origin feature/build-pipeline

# GitHub Actions should run builds
# Check Actions tab for success
```

---

### Sub-Phase 1: Code Signing (2 days)

**Goal**: Sign binaries for distribution.

**Tasks**:
- [ ] macOS: Obtain Apple Developer Certificate
- [ ] Windows: Obtain code signing certificate
- [ ] Configure signing in electron-builder
- [ ] Test installation on clean machines

**Note**: May require certificates (requires payment).

---

### Sub-Phase 2: Auto-Updates (2 days)

**Goal**: Implement auto-update via electron-updater.

**Files**:
- `packages/desktop/src/main.ts` - Auto-update setup
- `.github/workflows/release.yml` - Release asset generation

**Tasks**:
- [ ] Install `electron-updater`
- [ ] Check for updates on startup
- [ ] Download and apply updates
- [ ] Show update dialog to user

**Verification**:
```bash
# Test in dev mode
npm run dev:electron

# Simulate update check
# (would need real release for full test)
```

---

## Acceptance Criteria

- [ ] GitHub Actions builds all platforms
- [ ] Binaries signed (or ready for signing)
- [ ] Auto-updater works
- [ ] Users can install from GitHub Releases
- [ ] Updates install without user intervention