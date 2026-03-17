# Phase 1: Baseline integration tests for current flow

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Write tests capturing current behavior: API route contract, tool registration, display action rendering, interactive action blocking, agent state emission. These define what the migration must preserve.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/__tests__/api-chat.test.ts`
- [ ] `apps/web/src/__tests__/tool-adapter.test.ts`
- [ ] `apps/web/src/__tests__/display-actions.test.ts`

### Verification

- [ ] Test suite for API route request/response contract
- [ ] Test suite for tool adapter conversion
- [ ] Test suite for display action card rendering with mock data
- [ ] Test suite for interactive action blocking/resume flow
- [ ] All tests pass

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
