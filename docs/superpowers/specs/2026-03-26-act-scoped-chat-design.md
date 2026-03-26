# Act-Scoped Chat Architecture

## Problem

Chat sessions balloon in size as games progress. Messages are stored in localStorage (~5MB limit), rendered as a flat array (performance degrades at 200+ messages), and lack narrative structure. Players lose context in long sessions and can't easily review what happened.

## Solution

Introduce **acts** as the primary unit of chat — both for storage and rendering. The current act streams live, previous acts collapse into summary cards that lazy-load on expand. All acts persist server-side in SQLite.

## Architecture

### Data Model

New `acts` table in SQLite (alongside existing `sessions` table):

```sql
CREATE TABLE IF NOT EXISTS acts (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  act_number INTEGER NOT NULL,
  title TEXT,
  summary TEXT,
  summary_status TEXT NOT NULL DEFAULT 'none',
  key_events TEXT,
  messages TEXT NOT NULL DEFAULT '[]',
  message_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  opened_at TEXT NOT NULL,
  closed_at TEXT,
  UNIQUE(session_id, act_number)
);
CREATE INDEX IF NOT EXISTS idx_acts_session ON acts(session_id, act_number);
CREATE INDEX IF NOT EXISTS idx_acts_session_status ON acts(session_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_acts_one_active ON acts(session_id) WHERE status = 'active';
```

Notes:

- `summary_status`: `'none' | 'pending' | 'complete' | 'failed'` — tracks async summary generation
- `key_events`: JSON array of notable events for the stats strip
- `FOREIGN KEY` with `ON DELETE CASCADE` — cleaning up sessions cleans up acts
- Partial unique index enforces exactly one active act per session at the DB level
- `messages` column stores full `UIMessage[]` JSON blob — conscious trade-off for v1 simplicity (expected ~50-200KB per act at 40 messages). Full-replace on each save is acceptable at this scale.

TypeScript type:

```typescript
interface Act {
  id: string;
  sessionId: string;
  actNumber: number;
  title?: string;
  summary?: string;
  summaryStatus: "none" | "pending" | "complete" | "failed";
  keyEvents?: string[];
  messages: UIMessage[];
  messageCount: number;
  status: "active" | "closed";
  openedAt: string;
  closedAt?: string;
}

// Summary-only projection (no messages) for listing
interface ActSummary {
  id: string;
  actNumber: number;
  title?: string;
  summary?: string;
  summaryStatus: "none" | "pending" | "complete" | "failed";
  keyEvents?: string[];
  messageCount: number;
  status: "active" | "closed";
  openedAt: string;
  closedAt?: string;
}
```

Key constraints:

- One `active` act per session at any time (enforced by partial unique index)
- `messages` column stores full `UIMessage[]` JSON (same format as current localStorage)
- `summary` populated asynchronously after act closes; `summaryStatus` tracks progress
- Existing unused `messages` table stays as-is (different shape/concern — that table stores individual structured messages, acts store the full UI message array)

### Act Lifecycle

**Opening:**

- First act opens automatically when a session starts
- Each subsequent act opens immediately after the previous one closes
- Existing sessions with localStorage history get a one-time migration (all messages become Act 1, closed with generated summary, Act 2 opens as active)

**Closing triggers (hybrid):**

1. **GM-driven (primary):** `frame_scene` tool fires → system closes current act, opens new one. Scene framing output becomes first content of new act.

2. **Size pressure (soft nudge):** When current act exceeds ~40 messages, system appends to next API call's system prompt:
   ```
   The current scene has been running for a while. Consider using frame_scene
   to transition to a new scene when narratively appropriate.
   ```
   This is a nudge, not a command. The GM maintains narrative agency.

**Close sequence (client-driven):**

The server does NOT own the message array — the client (`useChat`) does. Therefore, act closing is **client-driven**:

1. `frame_scene` fires during streaming response (server-side tool execution)
2. Streaming completes (`status === 'ready'`)
3. Client detects `frame_scene` was called by scanning the last assistant message's tool call parts
4. Client POSTs to `POST /api/sessions/[id]/acts/active/close` with full current messages
5. Server closes the active act (messages saved, status → closed, `summary_status` → pending)
6. Server opens next act (act_number + 1, status: active)
7. Server returns `{ closedAct: ActSummary, newActNumber: number, splitIndex: number }`
8. Client calls `setMessages()` with only the messages after the split point (new act's messages)
9. Client adds the closed act summary to the act history list
10. Summary generation runs **asynchronously** in background — server emits `ACT_SUMMARY_READY` event when done

**Split index:** The split happens at the `frame_scene` tool call boundary. All messages up to and including the assistant message containing `frame_scene` belong to the closed act. Messages after that (if any) belong to the new act.

**Idempotency guard:** `closeAct()` uses a transaction that checks `status = 'active'` before closing. If no active act is found (e.g., double-fire), it returns a no-op result. Additionally, acts with fewer than 2 messages cannot be closed (prevents empty acts from rapid `frame_scene` calls).

**Summary generation (async):**

1. Act is closed immediately with `summary_status = 'pending'`
2. Background LLM call generates: title, 2-3 sentence recap, key events
3. On success: updates act with summary, sets `summary_status = 'complete'`, emits `ACT_SUMMARY_READY` event
4. On failure: sets `summary_status = 'failed'` — client shows "Summary unavailable" in the card
5. Client can retry summary generation via `POST /api/sessions/[id]/acts/[number]/summarize`

**Summary generation prompt:**
Given the act's messages, produce:

- `title`: Short act title (e.g., "The Tavern Meeting")
- `summary`: 2-3 sentence narrative recap
- `keyEvents`: Array of notable events (NPCs met, items found, combat outcomes, clocks advanced, clues discovered)

### Storage Layer

**New `ActManager`** in `packages/storage/src/managers/`:

- `getActSummaries(sessionId)` — returns `ActSummary[]` (no messages)
- `getAct(sessionId, actNumber)` — returns full `Act` with messages
- `getActiveAct(sessionId)` — returns current active act
- `saveActiveMessages(sessionId, messages)` — upserts messages into active act
- `closeAct(sessionId, summary, title)` — closes active act, opens next
- `openFirstAct(sessionId)` — creates Act 1 for new sessions
- `migrateFromLocalStorage(sessionId, messages)` — one-time migration

### API Routes

```
GET  /api/sessions/[id]/acts                 → ActSummary[] (no messages)
GET  /api/sessions/[id]/acts/[number]        → Act (full, with messages)
GET  /api/sessions/[id]/acts/active          → Act (current active act)
POST /api/sessions/[id]/acts/active/messages → save current messages (debounced)
POST /api/sessions/[id]/acts/active/close    → close active act, open next
POST /api/sessions/[id]/acts/[number]/summarize → retry summary generation
```

### Client Integration

**`useGameChat` changes:**

- On mount: fetch act summaries + active act messages (replaces localStorage read)
- On debounced save: POST to `/api/sessions/[id]/acts/active/messages` (replaces localStorage write)
- localStorage remains as write-through cache for offline resilience
- New `useActHistory` hook for fetching/expanding past acts

**Chat component structure:**

```tsx
{
  closedActs.map((act) => <ActSummaryCard key={act.id} act={act} onExpand={loadFullAct} />);
}
<ActiveActMessages messages={currentMessages} />;
```

### UI Components

**`ActSummaryCard`** — collapsed card for closed acts:

- Act number + title (e.g., "Act I: The Tavern Meeting")
- 2-3 sentence summary text
- Stats strip: message count, key event icons
- Click to expand → lazy-loads full messages from API
- Styled as a distinct visual block (not a chat bubble)

**`ActDivider`** — thin separator between acts when expanded, showing act title

**Scene transition UX:** When act closes mid-session:

1. Current messages collapse into summary card (animated via PixelMotion)
2. New scene framing appears below as first message of new act
3. Summary text may appear after a brief delay (background generation)

### EventBus Integration

New event types (added to `EventTypes` in `packages/tools/src/events/channels.ts`):

```typescript
ACT_SUMMARY_READY: {
  sessionId: string;
  actNumber: number;
  summary: ActSummary; // now includes title, summary text, keyEvents
}
```

Client subscribes to `ACT_SUMMARY_READY` to update the summary card when background generation completes. The act close itself is synchronous (client-driven via POST), so no event is needed for that.

### System Prompt Integration

In the chat API route, when building the system prompt:

1. Count messages in current active act
2. If count > 40, append scene transition nudge
3. This integrates into the existing `buildSystemPrompt()` function

### Client Act Transition Flow

Detailed sequence when `frame_scene` triggers an act close:

```
Client                    Server                   SQLite
  |                         |                        |
  |-- useChat streaming --->|                        |
  |                         |-- frame_scene fires -->|
  |<-- streaming continues -|                        |
  |                         |                        |
  | (status === 'ready')    |                        |
  |                         |                        |
  | detect frame_scene      |                        |
  | in tool call parts      |                        |
  |                         |                        |
  |-- POST /close --------->|                        |
  | { messages: UIMessage[] |-- closeAct() --------->|
  |   splitIndex: N }       |   (transaction:        |
  |                         |    check active,       |
  |                         |    save messages,      |
  |                         |    set closed+pending, |
  |                         |    open next act)      |
  |<-- { closedAct, --------|<-----------------------|
  |     newActNumber }      |                        |
  |                         |                        |
  | setMessages(newActMsgs) |-- background LLM ----->|
  | add summary card        |   summarize()          |
  |                         |-- update summary ----->|
  |<-- ACT_SUMMARY_READY --|   (via EventBus)       |
  | update card with summary|                        |
```

**Key design decision:** The shared `frame_scene` tool (`packages/tools/src/scene-framing/`) is NOT modified. Act closing is entirely a web-app concern handled in the client and API routes. This preserves the transport-agnostic architecture — `frame_scene` works identically via MCP, LangGraph, or web chat.

## Migration Strategy

**Schema:** The `acts` DDL is added to `initializeSchema()` in `packages/storage/src/sqlite/schema.ts`. Uses `CREATE TABLE IF NOT EXISTS`, so existing databases get the new table on next startup with no destructive changes.

**Existing sessions:**

- On first load after deployment, if session has no acts in SQLite but has localStorage messages:
  1. Create Act 1 with those messages, status: closed, `summary_status: 'pending'`
  2. Generate summary **lazily in background** (not blocking page load)
  3. Create Act 2, status: active, empty messages
  4. Clear localStorage for that session after successful server save
- If no localStorage messages exist, just create Act 1 as active
- Race condition guard: uses `INSERT OR IGNORE` for act creation so concurrent tabs don't conflict

**New sessions:**

- Act 1 created automatically on session creation

## Non-Goals

- Virtualization (not needed yet — acts naturally cap the rendered message count)
- Cross-session narrative (future: "Story So Far" across sessions)
- Manual act splitting/merging by players
- Act-level replay/playback

## Dependencies

- Existing: `packages/storage` (SQLite, schema), `packages/tools` (frame_scene), EventBus
- New: `ActManager`, API routes, `useActHistory` hook, `ActSummaryCard` component
