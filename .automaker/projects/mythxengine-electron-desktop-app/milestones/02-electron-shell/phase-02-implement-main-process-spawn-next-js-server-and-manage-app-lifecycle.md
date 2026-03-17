# Phase 2: Implement main process — spawn Next.js server and manage app lifecycle

**Duration**: 2+ weeks
**Owner**: TBD
**Dependencies**: None
**Parallel Work**: Can run alongside other phases (if applicable)

---

## Overview

Write apps/desktop/src/main.ts following AVA's pattern. Main process: finds a free port dynamically, spawns the Next.js server (node server.js) as a child process with correct env vars (PORT, HOSTNAME, ANTHROPIC_API_KEY, LANGGRAPH_DEPLOYMENT_URL), waits for server to be ready (health check loop), then creates BrowserWindow loading http://localhost:{port}. Handle app lifecycle: graceful shutdown of child process on quit, show loading screen while server starts, handle server crash with error dialog. IPC handlers: getServerUrl, getApiKey (stored in userData), openExternal.

---

## Tasks

### Files to Create/Modify

- [ ] `apps/desktop/src/main.ts`

### Verification

- [ ] main.ts compiles with TypeScript
- [ ] Dynamic port allocation works (no hardcoded port)
- [ ] Next.js server spawned as child process
- [ ] BrowserWindow loads when server is ready
- [ ] Child process killed on app quit
- [ ] Error dialog shown if server fails to start
- [ ] getServerUrl IPC handler returns correct URL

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
