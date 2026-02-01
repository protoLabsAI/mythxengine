# PayloadCMS + Event Bus Integration QA Checklist

## Pre-requisites

- [ ] MongoDB running: `docker compose up -d` (from repo root)
- [ ] Environment configured: `cp .env.example .env` and set `PAYLOAD_SECRET`
- [ ] Dev server running: `pnpm dev`

---

## 1. Database Setup

```bash
# Start MongoDB
docker compose up -d

# Verify MongoDB is running
docker ps | grep mongo
```

- [ ] MongoDB container is running
- [ ] Connection string works: `mongodb://localhost:27017/rpg-mcp`

---

## 2. Admin UI Test

Navigate to: `http://localhost:3000/admin`

- [ ] Admin login page loads with styles
- [ ] Can create first user (or login if already created)
- [ ] Dashboard shows collections: Users, Sessions, Characters, Worlds, Messages, Media
- [ ] Collections are grouped correctly (Game, System)

### Create Test Data via Admin:

- [ ] Create a new Session manually
  - Set sessionId: `qa-test-session`
  - Set state: `{}`
  - Save successfully

- [ ] Create a new World manually
  - Set packId: `qa-test-world`
  - Set name: `QA Test World`
  - Save successfully

- [ ] Verify data persists (refresh page, data still there)

---

## 3. Tool Execution API Test

### List Available Tools:
```bash
curl http://localhost:3000/api/tools/execute
```

- [ ] Returns JSON with `count` and `tools` array
- [ ] Tools list includes: `roll_dice`, `create_session`, `get_session`, etc.

### Execute roll_dice Tool:
```bash
curl -X POST http://localhost:3000/api/tools/execute \
  -H "Content-Type: application/json" \
  -d '{"toolName":"roll_dice","params":{"expression":"2d6"}}'
```

- [ ] Returns `{"success": true, "toolName": "roll_dice", "result": {...}}`
- [ ] Result contains `total`, `rolls`, `expression`

### Execute Tool with Session (Persistence):
```bash
curl -X POST "http://localhost:3000/api/tools/execute?persist=true" \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"qa-api-session","toolName":"create_session","params":{"sessionId":"qa-api-session","name":"QA API Test"}}'
```

- [ ] Returns success
- [ ] Session appears in Admin UI under Sessions collection

---

## 4. WebSocket Connection Test

Open browser console on any page:

```javascript
// Connect to WebSocket
const ws = new WebSocket('ws://localhost:3000/ws/game/qa-test-session')

ws.onopen = () => console.log('Connected!')
ws.onmessage = (e) => console.log('Event:', JSON.parse(e.data))
ws.onerror = (e) => console.error('Error:', e)
ws.onclose = () => console.log('Disconnected')
```

- [ ] `Connected!` appears in console
- [ ] No errors on connection

### Test Event Bus Integration:

1. Keep WebSocket connected in browser
2. In Admin UI, edit the session `qa-test-session`
3. Change any field and save

- [ ] WebSocket receives `STATE_UPDATE` event in browser console
- [ ] Event payload contains updated session data

---

## 5. World Generation Progress Test (Event Bus)

### Simulate Progress Update via API:

```bash
# Update world generation phase
curl -X PATCH "http://localhost:3000/api/worlds/[WORLD_ID]" \
  -H "Content-Type: application/json" \
  -d '{"generationPhase":"wave1","generationProgress":25}'
```

(Replace `[WORLD_ID]` with the actual Payload document ID from admin)

With WebSocket connected to the world's packId:

```javascript
const ws = new WebSocket('ws://localhost:3000/ws/game/qa-test-world')
ws.onmessage = (e) => console.log('WorldGen Event:', JSON.parse(e.data))
```

- [ ] WebSocket receives `WORLDGEN_PROGRESS` event
- [ ] Event contains `phase`, `progress`, `message`

---

## 6. Frontend Integration Test

### Home Page:
Navigate to: `http://localhost:3000/`

- [ ] Page loads with dark theme styling
- [ ] No hydration errors in console

### Generate Page:
Navigate to: `http://localhost:3000/generate`

- [ ] Page loads correctly
- [ ] No console errors

### Game Session Page:
Navigate to: `http://localhost:3000/world/quick-start/session/[any-uuid]`

- [ ] Page loads with CopilotKit chat interface
- [ ] No hydration errors
- [ ] Chat interface is functional

---

## 7. Migration Verification

```bash
pnpm run migrate:dry-run
```

- [ ] Dry run completes without errors
- [ ] Reports correct counts of sessions and worlds

Verify migrated data in Admin:

- [ ] Sessions collection shows migrated sessions (30 expected)
- [ ] Worlds collection shows migrated world packs (5 expected)
- [ ] Session state data is accessible in each document

---

## 7b. World Pack Import API Test

### Get Usage Instructions:
```bash
curl http://localhost:3000/api/worlds/import
```

- [ ] Returns JSON with usage instructions and examples

### Import World Pack (Raw JSON):
```bash
curl -X POST http://localhost:3000/api/worlds/import \
  -H "Content-Type: application/json" \
  -d '{"meta":{"id":"test-import","name":"Test Import World"}}'
```

- [ ] Returns `{"success": true, "packId": "test-import", "action": "created"}`
- [ ] World appears in Admin UI under Worlds collection

### Import World Pack (File Upload):
```bash
curl -X POST http://localhost:3000/api/worlds/import \
  -F "file=@path/to/world.json"
```

- [ ] Returns success with packId from file

### Import with Upsert:
```bash
curl -X POST "http://localhost:3000/api/worlds/import?upsert=true" \
  -H "Content-Type: application/json" \
  -d '{"meta":{"id":"test-import","name":"Test Import World Updated"}}'
```

- [ ] Returns `{"action": "updated"}` for existing world
- [ ] World name updated in Admin UI

### Error Handling:
```bash
curl -X POST http://localhost:3000/api/worlds/import \
  -H "Content-Type: application/json" \
  -d '{"invalid": "data"}'
```

- [ ] Returns 400 with error message about missing meta.id

---

## 8. Collection Hooks Test

### Sessions Hook (STATE_UPDATE):

1. Connect WebSocket to a session
2. Edit session in Admin UI
3. Save changes

- [ ] WebSocket receives STATE_UPDATE event automatically

### Worlds Hook (WORLDGEN_PROGRESS):

1. Connect WebSocket to a world packId
2. Edit world's `generationPhase` in Admin UI
3. Save changes

- [ ] WebSocket receives WORLDGEN_PROGRESS event automatically

---

## 9. Error Handling

### Invalid Tool Name:
```bash
curl -X POST http://localhost:3000/api/tools/execute \
  -H "Content-Type: application/json" \
  -d '{"toolName":"nonexistent_tool","params":{}}'
```

- [ ] Returns 404 with `error: "Tool not found: nonexistent_tool"`
- [ ] Response includes `availableTools` array

### Invalid Tool Parameters:
```bash
curl -X POST http://localhost:3000/api/tools/execute \
  -H "Content-Type: application/json" \
  -d '{"toolName":"roll_dice","params":{}}'
```

- [ ] Returns 400 with validation error details
- [ ] Error message indicates missing `expression` field

---

## 10. Build Verification

```bash
# TypeScript check
pnpm exec tsc --noEmit

# Build
pnpm build
```

- [ ] TypeScript passes with no errors
- [ ] Build completes successfully

---

## Summary Checklist

| Component | Status |
|-----------|--------|
| MongoDB Connection | [ ] |
| Admin UI + Styles | [ ] |
| Collections (6) | [ ] |
| Tool Execution API | [ ] |
| WebSocket Server | [ ] |
| Event Bus (Memory) | [ ] |
| Collection Hooks | [ ] |
| Frontend Routes | [ ] |
| Migration Script | [ ] |
| TypeScript Build | [ ] |

---

## Known Limitations

1. **Event Bus**: Currently in-memory only (single process). Set `REDIS_URL` for production multi-process support (not yet implemented).

2. **Auth**: Admin requires login, but game sessions are anonymous. Add auth middleware if needed.

3. **WebSocket**: No authentication on WebSocket connections yet. Add token validation for production.
