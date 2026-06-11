> **ARCHIVED 2026-06-10** — historical fix note; the storage split it describes was resolved long ago (shared SQLite-backed tool context is the norm). Kept for history only.

# Agent Storage Integration Fix

## Problem

The agent was not seeing session data (characters, players, world pack) created by the UI even though the UI flows were working correctly.

## Root Cause

The application has **dual persistence**:

1. **MongoDB (Payload CMS)** - Used by web UI (`apps/web`)
   - Session data with characters, players, world pack
   - Stored in MongoDB database `rpg-mcp`
   - Accessed via Payload CMS collections

2. **File-based JSON** - Used by LangGraph agent (`apps/agent`)
   - Session JSON files in `data/*.session.json`
   - Empty skeleton session files
   - No character or player data

The agent was reading from JSON files while the UI was writing to MongoDB, causing a complete disconnect.

## Solution

Created **HTTP-based storage adapter** (`apps/agent/src/http-storage.ts`) that:

1. **Reads from Payload CMS API** - Gets full session state from MongoDB via HTTP
2. **Writes to Payload CMS API** - Updates session state in MongoDB
3. **Falls back to file storage** - If HTTP is unavailable (dev/offline mode)

### Changes Made

1. **`apps/agent/src/http-storage.ts`** (new file)
   - `HTTPSessionManager` class that talks to Payload CMS REST API
   - `GET /api/sessions?where[sessionId][equals]=X` to read full session
   - `POST /api/sessions` to create new sessions
   - `PATCH /api/sessions/{id}` to update existing sessions
   - Graceful fallback to file-based storage on errors

2. **`apps/agent/src/agent.ts`**
   - Changed import from `./storage.js` to `./http-storage.js`
   - Agent now uses HTTP-based session manager

3. **`apps/agent/.env`**
   - Added `WEB_API_BASE_URL=http://localhost:3000`
   - Agent connects to web server for session data

## How It Works

```
┌─────────────────┐                 ┌──────────────────┐
│   Web UI        │                 │  LangGraph Agent │
│  (port 3000)    │                 │   (port 8123)    │
└────────┬────────┘                 └────────┬─────────┘
         │                                   │
         │ writes                            │ HTTP GET/POST/PATCH
         ▼                                   ▼
    ┌────────────────────────────────────────┐
    │         MongoDB (Payload CMS)          │
    │   - sessions collection (full state)   │
    │   - characters collection              │
    │   - worlds collection                  │
    └────────────────────────────────────────┘
```

## Testing

1. **Restart the LangGraph agent server:**

   ```bash
   cd /home/josh/dev/mythxengine/apps/agent
   pnpm run dev
   ```

2. **Refresh the browser** to start a fresh agent connection

3. **Send a message** like "start game" or "let's play"

4. **Expected behavior:**
   - Agent should now see Phil (player) + Bill and Krill (AI teammates)
   - Agent should acknowledge the characters exist
   - Agent should see the world pack (worldPackId: a4d8c7c9-48cd-4ec3-bfb6-93826374d710)

## Verified Data

MongoDB has the correct data:

- Session ID: `a934df34-6c04-44b6-86d1-e3baf8790735`
- World Pack ID: `a4d8c7c9-48cd-4ec3-bfb6-93826374d710`
- Characters:
  - Phil (player, private-detective archetype, 8/8 HP)
  - Bill (AI, antiquarian archetype, 6/6 HP)
  - Krill (AI, journalist archetype, 7/7 HP)

## Future Improvements

1. **Direct MongoDB connection** - Agent could connect to MongoDB directly instead of HTTP
2. **Shared Payload instance** - Both servers could share a single Payload instance
3. **Event-driven sync** - Use event bus to sync changes bidirectionally
4. **Caching layer** - Cache session data in agent to reduce HTTP calls
