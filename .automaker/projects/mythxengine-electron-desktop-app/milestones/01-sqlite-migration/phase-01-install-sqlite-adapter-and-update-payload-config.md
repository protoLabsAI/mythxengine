# Phase 1: Install SQLite adapter and update Payload config

**Duration**: 0.5-1 week
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Install @payloadcms/db-sqlite, remove @payloadcms/db-mongodb from apps/web/package.json, update payload.config.ts to use sqliteAdapter pointing at ./data/mythx.db, remove MONGODB_URI from .env.example and replace with DB_PATH. Update server.ts to ensure data directory exists on startup. Run pnpm install and verify the app boots without MongoDB running.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/package.json`
- [ ] `apps/web/src/payload.config.ts`
- [ ] `apps/web/.env.example`
- [ ] `apps/web/server.ts`

### Verification

- [ ] pnpm install succeeds with @payloadcms/db-sqlite
- [ ] @payloadcms/db-mongodb removed from dependencies
- [ ] payload.config.ts uses sqliteAdapter with configurable DB path
- [ ] MONGODB_URI removed from .env.example
- [ ] App starts without MongoDB running (pnpm dev works)
- [ ] Payload admin panel loads at /admin
- [ ] pnpm typecheck passes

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
