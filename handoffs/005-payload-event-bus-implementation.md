# Handoff: PayloadCMS + Event Bus Implementation Complete

**Date**: 2026-01-31
**Handoff Number**: 005

---

## Overview/Summary

Successfully implemented the PayloadCMS + Event Bus architecture planned in handoff 004. The system now has:
- PayloadCMS with MongoDB backend for persistent storage
- Admin UI at `/admin` with working styles and authentication
- Event Bus with WebSocket server for real-time state updates
- Tool execution API at `/api/tools/execute`
- Collection hooks that auto-publish state changes
- Migration completed: 30 sessions + 5 world packs migrated from JSON files

**Phase 6 (World Gen Integration) remains as future work** - the `/generate` page still uses CopilotKit state streaming.

## Background/Context

### Why This Was Built

CopilotKit has a known ToolMessage format incompatibility with LangGraph.js (`tool_call_id` vs `toolCallId`), making state streaming unreliable for world generation progress. This implementation adopts the rogue-borg event bus pattern to provide reliable real-time updates while keeping CopilotKit for the chat UI where it works well.

### Key Decisions Made

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Database | MongoDB | Document-based aligns with existing JSON structure |
| Event Bus | Memory provider | Dev-focused, Redis-ready for production |
| Architecture | Hybrid | CopilotKit for chat, Event Bus for state |
| Migration | Full | No JSON file fallback, clean cut-over |
| Auth | Anonymous sessions | WebSocket has no auth yet |

## Current State

### Phase 1: PayloadCMS Setup ✅ COMPLETE

- [x] `payload.config.ts` - MongoDB adapter, 6 collections
- [x] `next.config.ts` - Added `withPayload` wrapper
- [x] `tsconfig.json` - Added `@payload-config` path
- [x] Admin routes at `(payload)/admin/`
- [x] API routes at `(payload)/api/`
- [x] Admin UI working with styles

### Phase 1B: Event Bus + WebSocket ✅ COMPLETE

- [x] `server.ts` - Custom server with WebSocket on `/ws/game/:sessionId`
- [x] `eventBus/index.ts` - Singleton with globalThis sharing
- [x] `eventBus/types.ts` - Channels, EventTypes, BusEvent
- [x] `eventBus/providers/memory.ts` - Full pub/sub implementation
- [x] `useEventBus.ts` hook - Auto-reconnect, typed events

### Phase 2: Collection Schemas ✅ COMPLETE

| Collection | Fields | Hooks |
|------------|--------|-------|
| Users | email, password (Payload default) | N/A |
| Sessions | sessionId, worldPackId, seq, state, gameTime, metadata | `afterChange` → STATE_UPDATE |
| Characters | characterId, session, name, archetypeId, sheet, isPlayer | N/A |
| Worlds | packId, name, tagline, tier, aesthetic, settings, compiled, generationPhase, generationProgress | `afterChange` → WORLDGEN_PROGRESS |
| Messages | sessionId, actorId, text, type, timestamp | N/A |
| Media | Payload default upload collection | N/A |

### Phase 3: Tool Execution API ✅ COMPLETE

- [x] `POST /api/tools/execute` - Execute tools with validation
- [x] `GET /api/tools/execute` - List available tools
- [x] `payload-tool-context.ts` - ISessionManager, IWorldPackManager, IEventBus adapters
- [x] Input validation with Zod schemas
- [x] Persistence via `?persist=true` query param

### Phase 4: Agent Integration ✅ COMPLETE

- [x] `payload-executor.ts` - HTTP wrapper with timeout
- [x] `cms-workflow-tools.ts` - 6 LangChain tools for CMS operations
- [x] Exports added to `packages/agents/src/tools/index.ts`

### Phase 5: Migration ✅ COMPLETE

- [x] `migrate-json-to-payload.ts` script
- [x] `--dry-run` flag for preview
- [x] `--data-dir` flag for custom paths
- [x] npm scripts: `migrate`, `migrate:dry-run`
- [x] 30 sessions migrated successfully
- [x] 5 world packs migrated successfully

### World Pack Import API ✅ COMPLETE

- [x] `POST /api/worlds/import` - Import world pack JSON
- [x] Supports raw JSON body or multipart file upload
- [x] Query params: `upsert`, `packId`, `status`
- [x] Shared importer module (`lib/world-pack-importer.ts`)

### Game Session State ✅ COMPLETE

- [x] Session page fetches from `/api/sessions/${sessionId}` (not CopilotKit state)
- [x] Subscribes to `agent.onRunFinalized` to refetch after tool execution
- [x] Game state (characters, combat, time) rendered from API response

### Phase 6: World Gen Integration ⏳ FUTURE WORK

- [ ] Update `world-gen-builder.ts` to use event bus instead of `copilotkitEmitState`
- [ ] Update `/generate` page to use `useEventBus` instead of CopilotKit state
- [ ] Create Worlds doc on generation start (not just completion)

## Technical Approach

### Route Group Architecture

Solved hydration issues by separating frontend and admin with route groups:

```
apps/web/src/app/
├── layout.tsx              # Minimal (just returns children)
├── (frontend)/             # Main app routes
│   ├── layout.tsx          # Dark theme HTML/body
│   ├── page.tsx            # Home
│   ├── generate/           # World generation
│   └── world/[worldId]/    # Game sessions
├── (payload)/              # PayloadCMS routes
│   ├── layout.tsx          # Payload theme + '@payloadcms/next/css'
│   └── admin/              # Admin UI
└── api/
    ├── tools/execute/      # Tool execution (NEW)
    └── ...existing routes
```

### Event Bus Pattern

```typescript
// Channel naming
const Channels = {
  state: (sessionId: string) => `session:${sessionId}:state`,
  worldGen: (packId: string) => `world:${packId}:gen`,
  chat: (sessionId: string) => `session:${sessionId}:chat`,
}

// Event types
const EventTypes = {
  STATE_UPDATE: 'STATE_UPDATE',
  WORLDGEN_PROGRESS: 'WORLDGEN_PROGRESS',
  CHAT_MESSAGE: 'CHAT_MESSAGE',
}
```

### WebSocket Server

Custom `server.ts` wraps Next.js and handles `/ws/game/:sessionId`:
- Bridges WebSocket to Event Bus subscriptions
- Implements ping/pong keepalive
- Auto-subscribes clients to session channels

## Key Files and Documentation

| File | Purpose |
|------|---------|
| `apps/web/src/payload.config.ts` | Main Payload configuration |
| `apps/web/server.ts` | Custom server with WebSocket |
| `apps/web/src/server/eventBus/` | Event Bus singleton + providers |
| `apps/web/src/collections/` | 6 Payload collection schemas |
| `apps/web/src/app/api/tools/execute/route.ts` | Tool execution endpoint |
| `apps/web/src/lib/payload-tool-context.ts` | ToolContext adapter for Payload |
| `apps/web/src/hooks/useEventBus.ts` | React hook for WebSocket state |
| `apps/web/src/scripts/migrate-json-to-payload.ts` | Migration script |
| `apps/web/src/lib/world-pack-importer.ts` | Shared world pack import logic |
| `apps/web/src/app/api/worlds/import/route.ts` | World pack import API endpoint |
| `packages/agents/src/tools/payload-executor.ts` | HTTP tool executor |
| `packages/agents/src/tools/cms-workflow-tools.ts` | LangChain CMS tools |
| `apps/web/QA-CHECKLIST.md` | Testing guide |
| `apps/web/IMPLEMENTATION-AUDIT.md` | Plan vs implementation |
| `docker-compose.yml` | MongoDB container |

## Acceptance Criteria

### Completed ✅

- [x] Event bus singleton accessible from Payload hooks
- [x] WebSocket server running on `/ws/game/:sessionId`
- [x] `useEventBus` hook ready for world gen progress
- [x] Payload collections for Sessions and WorldPacks
- [x] rpgAgent still works via CopilotKit (hybrid architecture)
- [x] Admin UI functional with authentication
- [x] Data migrated from JSON files
- [x] Game session page fetches state from API (not CopilotKit)
- [x] Session state refetched after agent runs complete

### Remaining (Phase 6 - World Gen Only)

- [ ] LangGraph world-gen agent publishes to event bus (not CopilotKit)
- [ ] `/generate` page receives real-time progress via WebSocket

## Open Questions/Considerations

1. **WebSocket Auth**: No authentication on WebSocket connections yet. Add token validation for production.

2. **Redis Event Bus**: Memory provider works for single-process dev. Set `REDIS_URL` for multi-process production.

3. **World Gen UI**: `/generate` page still uses CopilotKit state. Needs migration to `useEventBus`.

4. **Agent Tools**: CMS workflow tools created but not yet wired into world-gen agent.

5. **Payload Types**: Run `pnpm generate:types` to generate TypeScript types from collections.

## Next Steps

### Immediate (Phase 6 - World Gen Only)

1. **Update `world-gen-builder.ts`**:
   - Remove `copilotkitEmitState()` calls
   - Add `ctx.eventBus.publish(Channels.worldGen(packId), ...)`
   - Inject event bus into tool context

2. **Update `/generate` page**:
   - Remove CopilotKit state subscription
   - Use `useEventBus(packId)` hook for progress
   - Connect progress UI to WebSocket events

3. **Create Worlds doc on generation start**:
   - Currently created on completion
   - Should create with `generationPhase: 'seed'` at start
   - Update progress as generation proceeds

Note: Game session pages are already migrated - they fetch from API and refetch on agent run completion.

### Before Production

4. **Add WebSocket auth** - Validate tokens on connection

5. **Implement Redis provider** - For horizontal scaling

6. **Run QA checklist** - `apps/web/QA-CHECKLIST.md`

## Environment Variables

```bash
# Required
MONGODB_URI=mongodb://localhost:27017/rpg-mcp
PAYLOAD_SECRET=your-secret-min-32-chars

# Optional
PORT=3000
HOSTNAME=localhost
REDIS_URL=  # For production event bus
```

## Starting Development

```bash
# Start MongoDB
docker compose up -d

# Set environment
cp apps/web/.env.example apps/web/.env.local
# Edit PAYLOAD_SECRET

# Start dev server (uses custom server.ts)
cd apps/web && pnpm dev

# Verify
# - Admin UI: http://localhost:3000/admin
# - WebSocket: ws://localhost:3000/ws/game/test-session
# - Tool API: curl http://localhost:3000/api/tools/execute
```

## Related Documents

- Previous handoff (plan): `handoffs/004-event-bus-payload-architecture.md`
- QA testing guide: `apps/web/QA-CHECKLIST.md`
- Implementation audit: `apps/web/IMPLEMENTATION-AUDIT.md`
