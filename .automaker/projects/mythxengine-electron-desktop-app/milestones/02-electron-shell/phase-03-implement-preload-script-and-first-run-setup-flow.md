# Phase 3: Implement preload script and first-run setup flow

**Duration**: 1-1.5 weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Write apps/desktop/src/preload.ts exposing minimal electronAPI via contextBridge: getServerUrl(), openExternal(url), openDirectory(), getVersion(), isPackaged(), getApiKey(), setApiKey(key), getLangGraphUrl(), setLangGraphUrl(url). Write a first-run setup page (apps/desktop/src/setup.html + setup.ts) that prompts for Anthropic API key and LangGraph URL when they are not configured, storing them in electron userData. The main process shows setup window before the main app window if config is missing.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/src/preload.ts`
- [ ] `apps/desktop/src/setup.html`
- [ ] `apps/desktop/src/setup.ts`

### Verification

- [ ] preload.ts exposes electronAPI via contextBridge
- [ ] contextIsolation: true, nodeIntegration: false
- [ ] getApiKey/setApiKey persists to userData/.api-key
- [ ] getLangGraphUrl/setLangGraphUrl persists to userData/.config.json
- [ ] Setup window shown when API key missing
- [ ] Main window opens after setup completes
- [ ] pnpm typecheck passes on apps/desktop

---

## Deliverables

- [ ] Code implemented and working
- [ ] Tests passing
- [ ] Documentation updated

---

## Handoff Checklist

Before marking Phase 3 complete:

- [ ] All tasks complete
- [ ] Tests passing
- [ ] Code reviewed
- [ ] PR merged to main
- [ ] Team notified

**Next**: Phase 4
