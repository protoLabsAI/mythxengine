# M3 Phase 2: SQLite Migration

**Duration**: 1 week
**Owner**: Backend Lead
**Dependencies**: Phase 1 complete

---

## Overview

Migrate from MongoDB to SQLite for desktop-first persistence. Use Payload CMS's SQLite adapter for local file-based data storage.

---

## Sub-Phases

### Sub-Phase 0: SQLite Setup (2 days)

**Goal**: Configure Payload CMS to use SQLite adapter.

**Tasks**:
- [ ] Install `@payloadcms/db-sqlite` package
- [ ] Create SQLite adapter config
- [ ] Set up file location in user app directory
- [ ] Test connection

**Files to Modify**:
- `payload.config.ts` - Switch database adapter
- `packages/mcp-server/src/index.ts` - Initialize with SQLite

**Verification**:
```bash
pnpm build
# Should compile without database errors
```

---

### Sub-Phase 1: Data Migration (3 days)

**Goal**: Migrate existing MongoDB collections to SQLite schema.

**Tasks**:
- [ ] Export MongoDB collections as JSON
- [ ] Transform to SQLite schema format
- [ ] Create migration script
- [ ] Test migration integrity

**Acceptance Criteria**:
- [ ] All data migrates without loss
- [ ] Foreign keys maintain integrity
- [ ] Queries work on SQLite

---

### Sub-Phase 2: File Storage (2 days)

**Goal**: Move file attachments to local filesystem.

**Tasks**:
- [ ] Configure local disk storage adapter
- [ ] Store files in `~/.mythxengine/files/`
- [ ] Update references in database

**Acceptance Criteria**:
- [ ] Files persist across restarts
- [ ] References resolve correctly

---

## Acceptance Criteria

- [ ] Database file created at `~/.mythxengine/data/mythx.db`
- [ ] All existing data accessible
- [ ] No network calls for persistence
- [ ] File storage working locally
- [ ] App runs offline