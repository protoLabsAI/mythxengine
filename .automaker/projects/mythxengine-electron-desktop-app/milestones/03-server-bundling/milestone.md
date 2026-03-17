# M3: Server Bundling

**Status**: 🔴 Not started
**Duration**: 2-4 weeks (estimated)
**Dependencies**: None

---

## Overview

Create a prepare-server.mjs script that bundles the built apps/web output with its required node_modules into a self-contained directory for Electron's extraResources. This is the critical step that makes the app distributable.

---

## Phases

| Phase | File                                                                                                                               | Duration | Dependencies | Owner |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------ | ----- |
| 1     | [phase-01-write-prepare-server-mjs-bundle-script.md](./phase-01-write-prepare-server-mjs-bundle-script.md)                         | 2 weeks  | None         | TBD   |
| 2     | [phase-02-configure-electron-builder-and-test-packaged-build.md](./phase-02-configure-electron-builder-and-test-packaged-build.md) | 1 week   | None         | TBD   |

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

**Next**: [Phase 1](./phase-01-write-prepare-server-mjs-bundle-script.md)
