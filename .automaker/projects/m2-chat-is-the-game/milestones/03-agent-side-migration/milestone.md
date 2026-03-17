# M3: Agent-Side Migration

**Status**: 🔴 Not started
**Duration**: 2-4 weeks (estimated)
**Dependencies**: None

---

## Overview

Update the LangGraph agent to use CopilotKit frontend actions instead of set_stage tool and custom interrupt system.

---

## Phases

| Phase | File                                                                                                                         | Duration | Dependencies | Owner |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | -------- | ------------ | ----- |
| 1     | [phase-01-update-agent-to-emit-frontend-actions.md](./phase-01-update-agent-to-emit-frontend-actions.md)                     | 1 week   | None         | TBD   |
| 2     | [phase-02-update-agent-prompts-for-action-based-rendering.md](./phase-02-update-agent-prompts-for-action-based-rendering.md) | 1 week   | None         | TBD   |

---

## Success Criteria

M3 is **complete** when:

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

## Handoff to M4

Once M3 is complete, the following can begin:

- Next milestone phases that depend on this work
- Parallel work streams that were blocked

---

**Next**: [Phase 1](./phase-01-update-agent-to-emit-frontend-actions.md)
