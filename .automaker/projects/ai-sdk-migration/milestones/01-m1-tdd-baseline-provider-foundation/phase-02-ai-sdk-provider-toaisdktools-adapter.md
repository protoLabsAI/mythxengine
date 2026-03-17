# Phase 2: AI SDK provider + toAISDKTools adapter

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Create Anthropic provider with credential chain. Build toAISDKTools() adapter converting @rpg-mcp/tools to AI SDK tool() format. Add activeTools phase selector.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/web/src/lib/ai-provider.ts`
- [ ] `apps/web/src/lib/tool-adapter.ts`
- [ ] `apps/web/src/lib/active-tools.ts`

### Verification

- [ ] getAnthropicModel() returns configured model
- [ ] Credential chain: env var then CLI OAuth fallback
- [ ] toAISDKTools() converts all 116 shared tools
- [ ] activeTools() returns phase-appropriate subset
- [ ] Unit tests pass for provider and adapter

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
