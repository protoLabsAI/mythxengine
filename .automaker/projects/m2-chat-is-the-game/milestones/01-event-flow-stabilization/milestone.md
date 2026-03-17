# M1: Event Flow Stabilization

**Status**: 🔴 Not started
**Duration**: 3-6 weeks (estimated)
**Dependencies**: None

---

## Overview

Fix remaining audit items 4-12. Clean foundation before architectural migration.

---

## Phases

| Phase | File                                                                                                                     | Duration  | Dependencies | Owner |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | --------- | ------------ | ----- |
| 1     | [phase-01-fix-clock-payloads-and-character-event-safety.md](./phase-01-fix-clock-payloads-and-character-event-safety.md) | 0.5 weeks | None         | TBD   |
| 2     | [phase-02-clean-dead-events-and-fix-race-conditions.md](./phase-02-clean-dead-events-and-fix-race-conditions.md)         | 0.5 weeks | None         | TBD   |
| 3     | [phase-03-fix-type-casts-and-remove-debug-artifacts.md](./phase-03-fix-type-casts-and-remove-debug-artifacts.md)         | 0.5 weeks | None         | TBD   |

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

**Next**: [Phase 1](./phase-01-fix-clock-payloads-and-character-event-safety.md)
