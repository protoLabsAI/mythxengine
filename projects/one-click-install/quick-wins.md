# Quick Wins

Low-effort, high-payoff items to tackle before diving into full Electron implementation.

## Immediate (30 min total)

### 1. Health Check Endpoint (~5 min)

**File**: `apps/web/src/app/api/health/route.ts`

```typescript
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
}
```

Useful for: Electron startup, cloud monitoring, load balancer health checks.

---

### 2. Standalone Output Flag (~2 min)

**File**: `apps/web/next.config.ts`

```typescript
const nextConfig: NextConfig = {
  output: process.env.ELECTRON_BUILD ? "standalone" : undefined,
  // ... existing config
};
```

No behavior change unless `ELECTRON_BUILD=1` is set.

---

### 3. SQLite Dual-Adapter (~30 min)

**Install**:

```bash
pnpm --filter @mythxengine/web add @payloadcms/db-sqlite
```

**File**: `apps/web/src/payload.config.ts`

```typescript
const getAdapter = () => {
  if (process.env.DATABASE_TYPE === 'sqlite') {
    const { sqliteAdapter } = require('@payloadcms/db-sqlite');
    return sqliteAdapter({
      client: { url: process.env.DATABASE_URL || 'file:./data/rpg-mcp.db' },
    });
  }
  const { mongooseAdapter } = require('@payloadcms/db-mongodb');
  return mongooseAdapter({
    url: process.env.MONGODB_URI || 'mongodb://localhost:27017/rpg-mcp',
  });
};

// In buildConfig:
db: getAdapter(),
```

Test with: `DATABASE_TYPE=sqlite pnpm --filter @mythxengine/web dev`

---

### 4. Environment Templates (~15 min)

**File**: `apps/web/.env.example`

```env
# ===================
# Cloud Deployment
# ===================
# DATABASE_TYPE not set = MongoDB (default)
MONGODB_URI=mongodb://localhost:27017/rpg-mcp
PAYLOAD_SECRET=change-me-in-production

# CopilotKit / LangGraph
NEXT_PUBLIC_AGENT_MODE=copilotkit
COPILOTKIT_REMOTE_URL=http://localhost:8123

# ===================
# Desktop Deployment
# ===================
# DATABASE_TYPE=sqlite
# DATABASE_URL=file:./data/rpg-mcp.db
# NEXT_PUBLIC_AGENT_MODE=direct
```

---

## Soon (before Electron)

### 5. Direct Agent Endpoint (~2 hrs)

Critical path for desktop - removes LangGraph CLI dependency.

See: [phase-2-in-process-agents.md](./phase-2-in-process-agents.md)

---

## Cloud vs Desktop Matrix

| Aspect    | Cloud               | Desktop           |
| --------- | ------------------- | ----------------- |
| Database  | MongoDB (hosted)    | SQLite (local)    |
| Agents    | LangGraph CLI/Cloud | In-process        |
| Frontend  | CopilotKit          | Direct invocation |
| Auth      | Clerk/Payload       | Local-only (TBD)  |
| Licensing | Subscription        | Keygen.sh         |
| CI/CD     | Vercel/Railway      | GitHub Actions    |
| Updates   | Auto (platform)     | electron-updater  |

## Open Questions

1. **Desktop auth**: Single-user local-only, or multi-user with local auth?
2. **Data portability**: Export/import between cloud ↔ desktop?
3. **Feature parity**: Collaboration cloud-only? Offline desktop-only?
