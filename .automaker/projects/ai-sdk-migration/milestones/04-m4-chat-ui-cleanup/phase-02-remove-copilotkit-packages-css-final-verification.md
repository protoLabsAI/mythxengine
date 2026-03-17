# Phase 2: Remove CopilotKit packages + CSS + final verification

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Remove all @copilotkit/\* deps. Delete /api/copilotkit. Remove CSS overrides. Full build + test + grep verification.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/package.json`
- [ ] `packages/agents/package.json`
- [ ] `apps/web/src/app/api/copilotkit/route.ts`
- [ ] `apps/web/src/app/(frontend)/layout.tsx`
- [ ] `apps/web/src/app/globals.css`

### Verification

- [ ] Zero @copilotkit/\* in any package.json
- [ ] /api/copilotkit deleted
- [ ] CSS overrides removed
- [ ] grep -r @copilotkit returns zero
- [ ] pnpm build passes (19 tasks)
- [ ] pnpm test passes (25 tasks)
- [ ] Solo flow works end-to-end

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
