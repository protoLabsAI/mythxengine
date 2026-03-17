# M1: SQLite Migration

**Status**: 🔴 Not started
**Duration**: 2-4 weeks (estimated)
**Dependencies**: None

---

## Overview

Swap Payload CMS from MongoDB to SQLite using @payloadcms/db-sqlite. Remove the MongoDB requirement so the app can run with zero external database services. Validate all 6 collections work correctly with the new adapter.

---

## Phases

| Phase | File                                                                                                                                 | Duration  | Dependencies | Owner |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------ | --------- | ------------ | ----- |
| 1     | [phase-01-install-sqlite-adapter-and-update-payload-config.md](./phase-01-install-sqlite-adapter-and-update-payload-config.md)       | 0.5 weeks | None         | TBD   |
| 2     | [phase-02-validate-all-collections-and-api-routes-with-sqlite.md](./phase-02-validate-all-collections-and-api-routes-with-sqlite.md) | 1 week    | None         | TBD   |

---

## Success Criteria

M1 is **complete** when:

- [ ] All phases complete
- [ ] Tests passing
- [ ] Documentation updated
- [ ] Team reviewed and approved

---

## Outputs

### For Next Milestone

- Foundation work ready for dependent features
- APIs stable and documented
- Types exported and usable

---

## Handoff to M2

Once M1 is complete, the following can begin:

- Next milestone phases that depend on this work
- Parallel work streams that were blocked

---

**Next**: [Phase 1](./phase-01-install-sqlite-adapter-and-update-payload-config.md)
