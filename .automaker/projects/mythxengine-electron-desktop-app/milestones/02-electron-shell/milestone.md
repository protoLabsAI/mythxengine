# M2: Electron Shell

**Status**: 🔴 Not started
**Duration**: 3-6 weeks (estimated)
**Dependencies**: None

---

## Overview

Create apps/desktop as a new pnpm workspace Electron package using vite-plugin-electron. Implement main process, preload script, and renderer. Main process spawns the Next.js server as a child process on a dynamic port.

---

## Phases

| Phase | File                                                                                                                                                                   | Duration  | Dependencies | Owner |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------ | ----- |
| 1     | [phase-01-scaffold-apps-desktop-package-with-electron-vite.md](./phase-01-scaffold-apps-desktop-package-with-electron-vite.md)                                         | 0.5 weeks | None         | TBD   |
| 2     | [phase-02-implement-main-process-spawn-next-js-server-and-manage-app-lifecycle.md](./phase-02-implement-main-process-spawn-next-js-server-and-manage-app-lifecycle.md) | 2 weeks   | None         | TBD   |
| 3     | [phase-03-implement-preload-script-and-first-run-setup-flow.md](./phase-03-implement-preload-script-and-first-run-setup-flow.md)                                       | 1 week    | None         | TBD   |

---

## Success Criteria

M2 is **complete** when:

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

## Handoff to M3

Once M2 is complete, the following can begin:

- Next milestone phases that depend on this work
- Parallel work streams that were blocked

---

**Next**: [Phase 1](./phase-01-scaffold-apps-desktop-package-with-electron-vite.md)
