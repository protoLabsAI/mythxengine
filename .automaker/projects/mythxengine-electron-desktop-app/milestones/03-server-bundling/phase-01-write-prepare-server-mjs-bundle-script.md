# Phase 1: Write prepare-server.mjs bundle script

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create apps/desktop/scripts/prepare-server.mjs following AVA's pattern. Script: (1) Build apps/web with next build, (2) Copy .next/, public/, server.js (compiled), src/payload.config, package.json to server-bundle/, (3) Copy all @rpg-mcp/\* workspace packages that apps/web depends on, (4) Run npm install --omit=dev in server-bundle/, (5) Resolve symlinks to real directory copies (required for cross-arch electron-builder). Also create a minimal server entry point at apps/desktop/server-entry.js that sets process.env correctly before requiring the Next.js server.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/scripts/prepare-server.mjs`
- [ ] `apps/desktop/server-entry.js`

### Verification

- [ ] Script runs without errors: node scripts/prepare-server.mjs
- [ ] server-bundle/ directory created with Next.js build output
- [ ] All @rpg-mcp/\* workspace packages copied
- [ ] npm install in server-bundle completes
- [ ] No symlinks in server-bundle/ (all resolved to real copies)
- [ ] Running node server-bundle/server.js starts the Next.js server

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
