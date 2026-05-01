# One-Click Desktop Distribution

Package RPG MCP as an Electron desktop app with SQLite persistence and optional licensing.

## Quick Links

| Phase | Document                                            | Status   |
| ----- | --------------------------------------------------- | -------- |
| 1     | [SQLite Migration](./phase-1-sqlite-migration.md)   | Ready    |
| 2     | [In-Process Agents](./phase-2-in-process-agents.md) | Ready    |
| 3     | [Electron Shell](./phase-3-electron-shell.md)       | Ready    |
| 4     | [Build Pipeline](./phase-4-build-pipeline.md)       | Ready    |
| 5     | [Licensing](./phase-5-licensing.md)                 | Deferred |

## Architecture Overview

### Current vs Desktop Architecture

```
CURRENT (Cloud/Dev):
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Browser   │────▶│   Next.js App    │────▶│    MongoDB      │
└─────────────┘     └────────┬─────────┘     └─────────────────┘
                             │
                             ▼
                    ┌────────────────────┐
                    │   LangGraph CLI    │  (Port 8123)
                    │   + Redis/Postgres │
                    └────────────────────┘

DESKTOP:
┌─────────────────────────────────────────────────────────────┐
│                     Electron Shell                           │
│  ┌───────────────────────────────────────────────────────┐  │
│  │                   BrowserWindow                        │  │
│  │              (localhost:{dynamic-port})                │  │
│  └───────────────────────────────────────────────────────┘  │
│                            │                                 │
│  ┌─────────────────────────┴─────────────────────────────┐  │
│  │               Next.js Standalone Server                │  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │  │
│  │  │  PayloadCMS  │  │ Agent Graphs │  │   API       │  │  │
│  │  │   (Admin)    │  │ (In-Process) │  │   Routes    │  │  │
│  │  └──────┬───────┘  └──────────────┘  └─────────────┘  │  │
│  │         │                                              │  │
│  │         ▼                                              │  │
│  │  ┌──────────────┐                                      │  │
│  │  │    SQLite    │  ~/Library/Application Support/      │  │
│  │  │   (Local)    │        RPG MCP/data/                 │  │
│  │  └──────────────┘                                      │  │
│  └────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

### Key Architecture Decision: In-Process Agents

The current `apps/agent` uses `@langchain/langgraph-cli` which is a **development tool**, not suitable for production bundling:

- Requires Python runtime internally
- Needs external dependencies (Redis, Postgres)
- Has licensing concerns for redistribution

**Solution**: The agent graphs (`rpgAgent`, `worldGenAgent`) from `@mythxengine/agents` are pure JavaScript StateGraphs. They can be invoked directly from Next.js API routes without the CLI.

```typescript
// Current: External process
Next.js → CopilotKit → HTTP → LangGraph CLI (port 8123) → Agent Graphs

// Desktop: In-process
Next.js → Direct function call → Agent Graphs (MemorySaver checkpointer)
```

## Why This Stack?

| Component         | Choice           | Rationale                                                                       |
| ----------------- | ---------------- | ------------------------------------------------------------------------------- |
| Desktop Framework | Electron         | Native Node.js - Next.js, PayloadCMS, and agent graphs run without modification |
| Database          | SQLite           | Single file, no daemon, PayloadCMS has official adapter                         |
| Licensing         | Keygen.sh        | SaaS ($49-299/mo), handles machine limits, offline validation                   |
| Updates           | electron-updater | GitHub Releases with delta updates                                              |

### Why Not Alternatives?

- **Tauri**: Smaller binaries but requires running Node.js as sidecar processes with complex IPC
- **Keep MongoDB**: Requires bundling 700MB+ MongoDB daemon with complex startup
- **Self-hosted licensing**: 2-4 weeks dev + ongoing server maintenance

## Project Structure (After Implementation)

```
rpg-mcp/
├── apps/
│   ├── web/              # Next.js (dual MongoDB/SQLite support)
│   ├── agent/            # LangGraph CLI (cloud deployments only)
│   └── desktop/          # NEW: Electron wrapper
│       ├── package.json
│       ├── electron-builder.yml
│       ├── src/
│       │   ├── main/
│       │   │   ├── index.ts
│       │   │   ├── server-manager.ts
│       │   │   ├── database.ts
│       │   │   └── licensing.ts
│       │   └── preload/
│       │       └── index.ts
│       └── resources/
│           └── icons/
├── packages/             # Unchanged
└── ...
```

## Estimated Bundle Size

| Component           | Size        |
| ------------------- | ----------- |
| Electron runtime    | ~90 MB      |
| Next.js standalone  | ~43 MB      |
| Node modules (prod) | ~50 MB      |
| Static assets       | ~18 MB      |
| **Total**           | **~200 MB** |

## Costs

| Item            | Cost                      |
| --------------- | ------------------------- |
| Keygen.sh       | $49-299/month             |
| Apple Developer | $99/year                  |
| Windows EV Cert | ~$400/year                |
| GitHub Actions  | Free (public) or included |

## Open Questions

1. **Payment provider**: Gumroad, LemonSqueezy, or Stripe?
2. **Machine limit**: How many machines per license? (typical: 2-3)
3. **Offline window**: 7 days before requiring reconnection?
4. **Beta channel**: Separate update channel for testers?
5. **Auth choice**: Stick with Payload CMS auth (simpler) or integrate Clerk?

## Verification Checklist

- [ ] SQLite: Run test suite with `DATABASE_TYPE=sqlite`
- [ ] Direct agents: Invoke world generation without LangGraph CLI running
- [ ] Electron build: `pnpm --filter @mythxengine/desktop build` produces installers
- [ ] End-to-end: Fresh install on clean machine, run full game session
