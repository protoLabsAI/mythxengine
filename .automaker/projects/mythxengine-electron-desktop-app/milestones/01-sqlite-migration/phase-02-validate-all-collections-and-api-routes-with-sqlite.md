# Phase 2: Validate all collections and API routes with SQLite

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Run through each of the 6 Payload collections (Sessions, Characters, Worlds, Messages, Media, Users) and verify CRUD operations work with SQLite. Test the /api/sessions, /api/worlds, and /api/tools/execute routes. Fix any SQLite-incompatible field types (Point fields not supported in SQLite — check all collections). Ensure the data directory is gitignored properly.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/collections/Sessions.ts`
- [ ] `apps/web/src/collections/Characters.ts`
- [ ] `apps/web/src/collections/Worlds.ts`
- [ ] `apps/web/src/collections/Messages.ts`
- [ ] `apps/web/src/collections/Media.ts`
- [ ] `apps/web/src/collections/Users.ts`
- [ ] `.gitignore`

### Verification

- [ ] All 6 collections create/read/update/delete without errors
- [ ] No Point field types used (SQLite limitation)
- [ ] /api/sessions endpoint returns 200
- [ ] /api/worlds endpoint returns 200
- [ ] data/mythx.db created automatically on first run
- [ ] data/\*.db added to .gitignore
- [ ] pnpm test passes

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
