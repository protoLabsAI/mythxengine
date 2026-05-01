# Act-Scoped Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce acts as the primary unit of chat — both for storage (SQLite) and rendering (collapsed summary cards for old acts, live messages for current act) — solving localStorage limits and long-session performance.

**Architecture:** New `acts` table in SQLite stores messages per act with async LLM-generated summaries. Act closing is client-driven: client detects `frame_scene` in completed responses, POSTs to close endpoint with final messages, server closes act and opens next. Summaries generate asynchronously (never block the user). Client renders past acts as collapsible summary cards, current act as live streaming chat. localStorage becomes a write-through cache for the active act only.

**Tech Stack:** SQLite (better-sqlite3), Vercel AI SDK v6 (useChat), React, Next.js API routes, EventBus, Zod

**Spec:** `docs/superpowers/specs/2026-03-26-act-scoped-chat-design.md`

---

## File Structure

### New Files

| File                                                                  | Responsibility                                                                   |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `packages/storage/src/managers/act-manager.ts`                        | SQLite CRUD for acts (open, close, save messages, list summaries, async summary) |
| `packages/storage/src/__tests__/act-manager.test.ts`                  | ActManager unit tests                                                            |
| `apps/web/src/app/api/sessions/[id]/acts/route.ts`                    | GET act summaries for a session                                                  |
| `apps/web/src/app/api/sessions/[id]/acts/active/route.ts`             | GET active act, POST save messages                                               |
| `apps/web/src/app/api/sessions/[id]/acts/active/close/route.ts`       | POST close active act (client-driven)                                            |
| `apps/web/src/app/api/sessions/[id]/acts/[number]/route.ts`           | GET full act by number                                                           |
| `apps/web/src/app/api/sessions/[id]/acts/[number]/summarize/route.ts` | POST retry summary generation                                                    |
| `apps/web/src/types/acts.ts`                                          | Client-safe Act/ActSummary types (no server-only imports)                        |
| `apps/web/src/hooks/useActHistory.ts`                                 | Client hook for fetching/managing act history                                    |
| `apps/web/src/components/chat/ActSummaryCard.tsx`                     | Collapsed summary card for closed acts                                           |

### Modified Files

| File                                             | Changes                                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `packages/storage/src/sqlite/schema.ts`          | Add `acts` table DDL with FK, partial unique index                                      |
| `packages/storage/src/index.ts`                  | Export `ActManager` and types                                                           |
| `apps/web/src/lib/sqlite-tool-context.ts`        | Add `getActManager()` singleton                                                         |
| `apps/web/src/hooks/use-game-chat.ts`            | Replace localStorage with server persistence, add frame_scene detection + close trigger |
| `apps/web/src/components/game/NarrativeChat.tsx` | Render act summary cards above active messages                                          |
| `apps/web/src/app/api/chat/route.ts`             | Inject scene-transition nudge when act exceeds 40 messages                              |
| `apps/web/src/app/api/chat/system-prompt.ts`     | Add `actMessageCount` param to `buildSystemPrompt`                                      |

Note: `packages/tools/src/scene-framing/frame-scene.ts` is NOT modified — act closing is a web-app concern, keeping shared tools transport-agnostic.

---

### Task 1: SQLite Schema — Add `acts` Table

**Files:**

- Modify: `packages/storage/src/sqlite/schema.ts`

- [ ] **Step 1: Add acts table DDL to SCHEMA_SQL**

In `packages/storage/src/sqlite/schema.ts`, add after the `messages` table block (before the closing backtick of `SCHEMA_SQL`):

```sql
-- Acts: chat history chunked by narrative act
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

- `summary_status`: tracks async summary generation ('none' | 'pending' | 'complete' | 'failed')
- `key_events`: JSON string array of notable events for the summary card stats strip
- FK with CASCADE: deleting a session cleans up its acts
- Partial unique index: DB-level enforcement of one active act per session

- [ ] **Step 2: Verify schema applies cleanly**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/storage`
Expected: Build succeeds. The schema uses `IF NOT EXISTS` so existing DBs won't break.

- [ ] **Step 3: Commit**

```bash
git add packages/storage/src/sqlite/schema.ts
git commit -m "feat(storage): add acts table to SQLite schema"
```

---

### Task 2: ActManager — Storage Layer

**Files:**

- Create: `packages/storage/src/managers/act-manager.ts`
- Create: `packages/storage/src/__tests__/act-manager.test.ts`
- Modify: `packages/storage/src/index.ts`

- [ ] **Step 1: Write failing tests for ActManager**

Create `packages/storage/src/__tests__/act-manager.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { initializeSchema } from "../../sqlite/schema.js";
import { ActManager } from "../act-manager.js";

describe("ActManager", () => {
  let db: Database.Database;
  let manager: ActManager;
  const SESSION_ID = "test-session-1";

  beforeEach(() => {
    db = new Database(":memory:");
    initializeSchema(db);
    manager = new ActManager(db);
  });

  describe("openFirstAct", () => {
    it("creates act 1 with active status", async () => {
      const act = await manager.openFirstAct(SESSION_ID);
      expect(act.actNumber).toBe(1);
      expect(act.status).toBe("active");
      expect(act.sessionId).toBe(SESSION_ID);
      expect(act.messages).toEqual([]);
    });

    it("returns existing act 1 if already exists", async () => {
      const first = await manager.openFirstAct(SESSION_ID);
      const second = await manager.openFirstAct(SESSION_ID);
      expect(first.id).toBe(second.id);
    });
  });

  describe("getActiveAct", () => {
    it("returns null when no acts exist", async () => {
      const result = await manager.getActiveAct(SESSION_ID);
      expect(result).toBeNull();
    });

    it("returns the active act", async () => {
      await manager.openFirstAct(SESSION_ID);
      const active = await manager.getActiveAct(SESSION_ID);
      expect(active).not.toBeNull();
      expect(active!.status).toBe("active");
    });
  });

  describe("saveActiveMessages", () => {
    it("updates messages in the active act", async () => {
      await manager.openFirstAct(SESSION_ID);
      const messages = [
        { id: "msg-1", role: "user", parts: [{ type: "text", text: "Hello" }] },
        { id: "msg-2", role: "assistant", parts: [{ type: "text", text: "Hi!" }] },
      ];
      await manager.saveActiveMessages(SESSION_ID, messages);

      const act = await manager.getActiveAct(SESSION_ID);
      expect(act!.messages).toHaveLength(2);
      expect(act!.messageCount).toBe(2);
    });

    it("throws if no active act exists", async () => {
      await expect(manager.saveActiveMessages(SESSION_ID, [])).rejects.toThrow("No active act");
    });
  });

  describe("closeAct", () => {
    it("closes active act and opens next", async () => {
      await manager.openFirstAct(SESSION_ID);
      await manager.saveActiveMessages(SESSION_ID, [
        { id: "msg-1", role: "user", parts: [{ type: "text", text: "test" }] },
      ]);

      const { closed, opened } = await manager.closeAct(SESSION_ID, {
        title: "The Beginning",
        summary: "The adventure begins.",
        keyEvents: ["Met the innkeeper"],
      });

      expect(closed.status).toBe("closed");
      expect(closed.title).toBe("The Beginning");
      expect(closed.summary).toBe("The adventure begins.");
      expect(closed.actNumber).toBe(1);
      expect(closed.closedAt).toBeTruthy();

      expect(opened.status).toBe("active");
      expect(opened.actNumber).toBe(2);
      expect(opened.messages).toEqual([]);
    });

    it("throws if no active act exists", async () => {
      await expect(manager.closeAct(SESSION_ID, { summary: "test" })).rejects.toThrow(
        "No active act"
      );
    });
  });

  describe("getActSummaries", () => {
    it("returns summaries without messages", async () => {
      await manager.openFirstAct(SESSION_ID);
      await manager.saveActiveMessages(SESSION_ID, [
        { id: "msg-1", role: "user", parts: [{ type: "text", text: "test" }] },
      ]);
      await manager.closeAct(SESSION_ID, { summary: "Act 1 done" });

      const summaries = await manager.getActSummaries(SESSION_ID);
      expect(summaries).toHaveLength(2); // closed act 1 + active act 2
      expect(summaries[0].summary).toBe("Act 1 done");
      expect(summaries[0]).not.toHaveProperty("messages");
    });
  });

  describe("getAct", () => {
    it("returns full act with messages", async () => {
      await manager.openFirstAct(SESSION_ID);
      await manager.saveActiveMessages(SESSION_ID, [
        { id: "msg-1", role: "user", parts: [{ type: "text", text: "test" }] },
      ]);

      const act = await manager.getAct(SESSION_ID, 1);
      expect(act).not.toBeNull();
      expect(act!.messages).toHaveLength(1);
    });

    it("returns null for non-existent act", async () => {
      const act = await manager.getAct(SESSION_ID, 99);
      expect(act).toBeNull();
    });
  });

  describe("getOrCreateActiveAct", () => {
    it("creates first act if none exist", async () => {
      const act = await manager.getOrCreateActiveAct(SESSION_ID);
      expect(act.actNumber).toBe(1);
      expect(act.status).toBe("active");
    });

    it("returns existing active act", async () => {
      await manager.openFirstAct(SESSION_ID);
      const act = await manager.getOrCreateActiveAct(SESSION_ID);
      expect(act.actNumber).toBe(1);
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/kj/dev/mythxengine && pnpm vitest run packages/storage/src/__tests__/act-manager.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement ActManager**

Create `packages/storage/src/managers/act-manager.ts`:

```typescript
/**
 * ActManager — SQLite-backed act storage
 *
 * Manages narrative acts for chat sessions. Each act contains a chunk of
 * UIMessages with an LLM-generated summary for collapsed display.
 */

import type Database from "better-sqlite3";
import { randomUUID } from "crypto";

// ─── Types ──────────────────────────────────────────────────────────────────

export type SummaryStatus = "none" | "pending" | "complete" | "failed";

export interface Act {
  id: string;
  sessionId: string;
  actNumber: number;
  title?: string;
  summary?: string;
  summaryStatus: SummaryStatus;
  keyEvents?: string[];
  messages: unknown[];
  messageCount: number;
  status: "active" | "closed";
  openedAt: string;
  closedAt?: string;
}

export interface ActSummary {
  id: string;
  actNumber: number;
  title?: string;
  summary?: string;
  summaryStatus: SummaryStatus;
  keyEvents?: string[];
  messageCount: number;
  status: "active" | "closed";
  openedAt: string;
  closedAt?: string;
}

export interface CloseActOptions {
  title?: string;
  summary: string;
  keyEvents?: string[];
}

// ─── Manager ────────────────────────────────────────────────────────────────

export class ActManager {
  private stmts: {
    getActive: Database.Statement;
    getByNumber: Database.Statement;
    listSummaries: Database.Statement;
    insert: Database.Statement;
    updateMessages: Database.Statement;
    closeAct: Database.Statement;
  };

  constructor(db: Database.Database) {
    this.stmts = {
      getActive: db.prepare(
        "SELECT * FROM acts WHERE session_id = ? AND status = 'active' LIMIT 1"
      ),
      getByNumber: db.prepare("SELECT * FROM acts WHERE session_id = ? AND act_number = ?"),
      listSummaries: db.prepare(
        `SELECT id, act_number, title, summary, key_events, message_count, status, opened_at, closed_at
         FROM acts WHERE session_id = ? ORDER BY act_number ASC`
      ),
      insert: db.prepare(
        `INSERT INTO acts (id, session_id, act_number, title, summary, key_events, messages, message_count, status, opened_at, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ),
      updateMessages: db.prepare("UPDATE acts SET messages = ?, message_count = ? WHERE id = ?"),
      closeAct: db.prepare(
        "UPDATE acts SET status = 'closed', title = ?, summary = ?, key_events = ?, closed_at = ? WHERE id = ?"
      ),
    };
  }

  async openFirstAct(sessionId: string): Promise<Act> {
    // Check if act 1 already exists
    const existing = this.stmts.getByNumber.get(sessionId, 1) as ActRow | undefined;
    if (existing) return rowToAct(existing);

    const id = `act-${randomUUID()}`;
    const now = new Date().toISOString();
    this.stmts.insert.run(id, sessionId, 1, null, null, null, "[]", 0, "active", now, null);
    return {
      id,
      sessionId,
      actNumber: 1,
      messages: [],
      messageCount: 0,
      status: "active",
      openedAt: now,
    };
  }

  async getActiveAct(sessionId: string): Promise<Act | null> {
    const row = this.stmts.getActive.get(sessionId) as ActRow | undefined;
    return row ? rowToAct(row) : null;
  }

  async getOrCreateActiveAct(sessionId: string): Promise<Act> {
    const active = await this.getActiveAct(sessionId);
    if (active) return active;
    return this.openFirstAct(sessionId);
  }

  async saveActiveMessages(sessionId: string, messages: unknown[]): Promise<void> {
    const active = await this.getActiveAct(sessionId);
    if (!active) throw new Error(`No active act for session ${sessionId}`);
    this.stmts.updateMessages.run(JSON.stringify(messages), messages.length, active.id);
  }

  async closeAct(
    sessionId: string,
    options: CloseActOptions
  ): Promise<{ closed: Act; opened: Act }> {
    const active = await this.getActiveAct(sessionId);
    if (!active) throw new Error(`No active act for session ${sessionId}`);

    const now = new Date().toISOString();
    const keyEventsJson = options.keyEvents ? JSON.stringify(options.keyEvents) : null;

    // Close current act
    this.stmts.closeAct.run(options.title ?? null, options.summary, keyEventsJson, now, active.id);

    // Open next act
    const nextNumber = active.actNumber + 1;
    const nextId = `act-${randomUUID()}`;
    this.stmts.insert.run(
      nextId,
      sessionId,
      nextNumber,
      null,
      null,
      null,
      "[]",
      0,
      "active",
      now,
      null
    );

    const closed: Act = {
      ...active,
      status: "closed",
      title: options.title,
      summary: options.summary,
      keyEvents: options.keyEvents,
      closedAt: now,
    };
    const opened: Act = {
      id: nextId,
      sessionId,
      actNumber: nextNumber,
      messages: [],
      messageCount: 0,
      status: "active",
      openedAt: now,
    };
    return { closed, opened };
  }

  async getActSummaries(sessionId: string): Promise<ActSummary[]> {
    const rows = this.stmts.listSummaries.all(sessionId) as ActSummaryRow[];
    return rows.map(rowToSummary);
  }

  async getAct(sessionId: string, actNumber: number): Promise<Act | null> {
    const row = this.stmts.getByNumber.get(sessionId, actNumber) as ActRow | undefined;
    return row ? rowToAct(row) : null;
  }
}

// ─── Row Mapping ────────────────────────────────────────────────────────────

interface ActRow {
  id: string;
  session_id: string;
  act_number: number;
  title: string | null;
  summary: string | null;
  key_events: string | null;
  messages: string;
  message_count: number;
  status: string;
  opened_at: string;
  closed_at: string | null;
}

interface ActSummaryRow {
  id: string;
  act_number: number;
  title: string | null;
  summary: string | null;
  key_events: string | null;
  message_count: number;
  status: string;
  opened_at: string;
  closed_at: string | null;
}

function rowToAct(row: ActRow): Act {
  return {
    id: row.id,
    sessionId: row.session_id,
    actNumber: row.act_number,
    title: row.title ?? undefined,
    summary: row.summary ?? undefined,
    keyEvents: row.key_events ? JSON.parse(row.key_events) : undefined,
    messages: JSON.parse(row.messages),
    messageCount: row.message_count,
    status: row.status as "active" | "closed",
    openedAt: row.opened_at,
    closedAt: row.closed_at ?? undefined,
  };
}

function rowToSummary(row: ActSummaryRow): ActSummary {
  return {
    id: row.id,
    actNumber: row.act_number,
    title: row.title ?? undefined,
    summary: row.summary ?? undefined,
    keyEvents: row.key_events ? JSON.parse(row.key_events) : undefined,
    messageCount: row.message_count,
    status: row.status as "active" | "closed",
    openedAt: row.opened_at,
    closedAt: row.closed_at ?? undefined,
  };
}
```

- [ ] **Step 4: Export ActManager from package index**

In `packages/storage/src/index.ts`, add after the SQLite-backed managers exports:

```typescript
export { ActManager } from "./managers/act-manager.js";
export type { Act, ActSummary, CloseActOptions } from "./managers/act-manager.js";
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd /Users/kj/dev/mythxengine && pnpm vitest run packages/storage/src/__tests__/act-manager.test.ts`
Expected: All tests PASS

- [ ] **Step 6: Commit**

```bash
git add packages/storage/src/managers/act-manager.ts packages/storage/src/__tests__/act-manager.test.ts packages/storage/src/index.ts
git commit -m "feat(storage): add ActManager for act-scoped chat persistence"
```

---

### Task 3: API Routes — Acts CRUD

**Files:**

- Create: `apps/web/src/app/api/sessions/[id]/acts/route.ts`
- Create: `apps/web/src/app/api/sessions/[id]/acts/active/route.ts`
- Create: `apps/web/src/app/api/sessions/[id]/acts/[number]/route.ts`
- Modify: `apps/web/src/lib/sqlite-tool-context.ts`

- [ ] **Step 1: Add getActManager singleton**

In `apps/web/src/lib/sqlite-tool-context.ts`, add after `_sessionMediaManager`:

```typescript
import { ActManager } from "@mythxengine/storage";

let _actManager: ActManager | null = null;

export function getActManager(): ActManager {
  if (!_actManager) {
    _actManager = new ActManager(getSharedDb());
  }
  return _actManager;
}
```

- [ ] **Step 2: Create acts list route**

Create `apps/web/src/app/api/sessions/[id]/acts/route.ts`:

```typescript
/**
 * GET /api/sessions/[id]/acts
 *
 * Returns act summaries (no messages) for a session.
 */

import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const manager = getActManager();
  const summaries = await manager.getActSummaries(sessionId);
  return Response.json({ acts: summaries });
}
```

- [ ] **Step 3: Create active act route**

Create `apps/web/src/app/api/sessions/[id]/acts/active/route.ts`:

```typescript
/**
 * GET /api/sessions/[id]/acts/active — get current active act with messages
 * POST /api/sessions/[id]/acts/active — save messages to active act
 */

import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const manager = getActManager();

  // Auto-create first act if none exist
  const act = await manager.getOrCreateActiveAct(sessionId);
  return Response.json({ act });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const { messages } = await req.json();

  if (!Array.isArray(messages)) {
    return Response.json({ error: "messages array required" }, { status: 400 });
  }

  const manager = getActManager();
  await manager.getOrCreateActiveAct(sessionId); // ensure act exists
  await manager.saveActiveMessages(sessionId, messages);
  return Response.json({ ok: true });
}
```

- [ ] **Step 4: Create act-by-number route**

Create `apps/web/src/app/api/sessions/[id]/acts/[number]/route.ts`:

```typescript
/**
 * GET /api/sessions/[id]/acts/[number] — get full act by number
 */

import { getActManager } from "@/lib/sqlite-tool-context";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; number: string }> }
) {
  const { id: sessionId, number: numStr } = await params;
  const actNumber = parseInt(numStr, 10);

  if (isNaN(actNumber) || actNumber < 1) {
    return Response.json({ error: "Invalid act number" }, { status: 400 });
  }

  const manager = getActManager();
  const act = await manager.getAct(sessionId, actNumber);

  if (!act) {
    return Response.json({ error: "Act not found" }, { status: 404 });
  }

  return Response.json({ act });
}
```

- [ ] **Step 5: Verify build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/storage`
Expected: Build succeeds

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/api/sessions/\[id\]/acts/ apps/web/src/lib/sqlite-tool-context.ts
git commit -m "feat(api): add acts CRUD API routes"
```

---

### Task 4: Client Hook — useActHistory

**Files:**

- Create: `apps/web/src/hooks/useActHistory.ts`

- [ ] **Step 1: Create useActHistory hook**

Create `apps/web/src/hooks/useActHistory.ts`:

```typescript
"use client";

/**
 * useActHistory — manages act history for a session
 *
 * Fetches act summaries on mount, provides lazy-loading for full acts,
 * and listens for ACT_CLOSED events to update in real-time.
 */

import { useState, useEffect, useCallback, useRef } from "react";
import type { ActSummary } from "@/types/acts";

interface ExpandedAct {
  actNumber: number;
  messages: unknown[];
  loading: boolean;
}

export interface UseActHistoryReturn {
  /** Summaries of all acts (no messages) */
  actSummaries: ActSummary[];
  /** Expanded acts with their messages */
  expandedActs: Map<number, ExpandedAct>;
  /** Load full messages for an act */
  expandAct: (actNumber: number) => Promise<void>;
  /** Collapse an expanded act */
  collapseAct: (actNumber: number) => void;
  /** Whether initial load is in progress */
  loading: boolean;
  /** Refresh summaries (e.g., after act close) */
  refresh: () => Promise<void>;
}

export function useActHistory(sessionId: string): UseActHistoryReturn {
  const [actSummaries, setActSummaries] = useState<ActSummary[]>([]);
  const [expandedActs, setExpandedActs] = useState<Map<number, ExpandedAct>>(new Map());
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);

  const fetchSummaries = useCallback(async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts`);
      if (res.ok) {
        const data = await res.json();
        if (mountedRef.current) {
          setActSummaries(data.acts ?? []);
        }
      }
    } catch (err) {
      console.error("[useActHistory] Failed to fetch summaries:", err);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    fetchSummaries();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchSummaries]);

  const expandAct = useCallback(
    async (actNumber: number) => {
      // Mark as loading
      setExpandedActs((prev) => {
        const next = new Map(prev);
        next.set(actNumber, { actNumber, messages: [], loading: true });
        return next;
      });

      try {
        const res = await fetch(`/api/sessions/${sessionId}/acts/${actNumber}`);
        if (res.ok) {
          const data = await res.json();
          if (mountedRef.current) {
            setExpandedActs((prev) => {
              const next = new Map(prev);
              next.set(actNumber, {
                actNumber,
                messages: data.act?.messages ?? [],
                loading: false,
              });
              return next;
            });
          }
        }
      } catch (err) {
        console.error(`[useActHistory] Failed to expand act ${actNumber}:`, err);
        setExpandedActs((prev) => {
          const next = new Map(prev);
          next.delete(actNumber);
          return next;
        });
      }
    },
    [sessionId]
  );

  const collapseAct = useCallback((actNumber: number) => {
    setExpandedActs((prev) => {
      const next = new Map(prev);
      next.delete(actNumber);
      return next;
    });
  }, []);

  return {
    actSummaries,
    expandedActs,
    expandAct,
    collapseAct,
    loading,
    refresh: fetchSummaries,
  };
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/hooks/useActHistory.ts
git commit -m "feat(web): add useActHistory hook for act history management"
```

---

### Task 5: Wire useGameChat to Server Persistence

**Files:**

- Modify: `apps/web/src/hooks/use-game-chat.ts`

- [ ] **Step 1: Replace localStorage save with server POST**

In `apps/web/src/hooks/use-game-chat.ts`, replace the `saveChatHistory` function and the save effect:

Replace the `saveChatHistory` function (lines 14-31) with:

```typescript
async function saveChatToServer(sessionId: string, messages: UIMessage[]): Promise<void> {
  try {
    // Only save user + assistant text messages, excluding [SYSTEM:*] commands
    const toSave = messages.filter((m) => {
      if (m.role !== "user" && m.role !== "assistant") return false;
      if (m.role === "user") {
        const text = m.parts?.find(
          (p): p is { type: "text"; text: string } => p.type === "text"
        )?.text;
        if (text?.startsWith("[SYSTEM:")) return false;
      }
      return true;
    });
    await fetch(`/api/sessions/${sessionId}/acts/active`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: toSave }),
    });
  } catch {
    // Server unavailable — silently ignore, localStorage fallback below
  }
}
```

Keep `saveChatHistory` (localStorage) as a fallback write-through cache alongside the server save.

- [ ] **Step 2: Replace localStorage load with server GET**

Replace the `loadChatHistory` restore effect (lines 156-165) with:

```typescript
// Restore chat history from server (active act) on mount
const restoredRef = useRef(false);
useEffect(() => {
  if (restoredRef.current) return;
  restoredRef.current = true;

  const restore = async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active`);
      if (res.ok) {
        const data = await res.json();
        const serverMessages = data.act?.messages;
        if (serverMessages && serverMessages.length > 0) {
          setMessages(serverMessages);
          return;
        }
      }
    } catch {
      // Fall through to localStorage
    }

    // Fallback: try localStorage (for migration of old sessions)
    const saved = loadChatHistory(sessionId);
    if (saved && saved.length > 0) {
      setMessages(saved);
    }
  };
  restore();
}, [sessionId, setMessages]);
```

- [ ] **Step 3: Update debounced save to use server**

Replace the save effect (lines 168-179) with:

```typescript
// Persist messages to server + localStorage when streaming completes
const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
useEffect(() => {
  if (messages.length > 0 && status === "ready") {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveChatToServer(sessionId, messages);
      saveChatHistory(sessionId, messages); // localStorage write-through
    }, 500);
  }
  return () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
  };
}, [status, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps
```

- [ ] **Step 4: Verify the app starts without errors**

Run: `cd /Users/kj/dev/mythxengine && pnpm dev --filter web`
Expected: App starts, chat loads. New sessions auto-create Act 1.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/hooks/use-game-chat.ts
git commit -m "feat(web): wire useGameChat to server-side act persistence"
```

---

### Task 6: ActSummaryCard UI Component

**Files:**

- Create: `apps/web/src/components/chat/ActSummaryCard.tsx`

- [ ] **Step 1: Create ActSummaryCard component**

Create `apps/web/src/components/chat/ActSummaryCard.tsx`:

```typescript
"use client";

/**
 * ActSummaryCard — collapsed summary of a closed act
 *
 * Shows act title, summary text, message count, and key events.
 * Click to expand and lazy-load full messages.
 */

import React, { useState } from "react";
import type { UIMessage } from "ai";
import { PixelMotion } from "@mythxengine/mythx-theme/motion";
import { Icon } from "@mythxengine/mythx-theme";
import { cn } from "@/lib/utils";
import { typo } from "@/lib/styles";
import type { ActSummary } from "@/types/acts";

export interface ActSummaryCardProps {
  /** Act summary data */
  act: ActSummary;
  /** Whether this act is currently expanded */
  expanded: boolean;
  /** Whether expansion is loading */
  loading: boolean;
  /** Callback to expand (lazy-load messages) */
  onExpand: () => void;
  /** Callback to collapse */
  onCollapse: () => void;
  /** Expanded messages (if loaded) */
  messages?: unknown[];
  /** Render function for expanded messages */
  renderMessages?: (messages: UIMessage[]) => React.ReactNode;
}

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

function toRoman(n: number): string {
  return ROMAN_NUMERALS[n - 1] ?? String(n);
}

export function ActSummaryCard({
  act,
  expanded,
  loading,
  onExpand,
  onCollapse,
  messages,
  renderMessages,
}: ActSummaryCardProps) {
  const title = act.title
    ? `Act ${toRoman(act.actNumber)}: ${act.title}`
    : `Act ${toRoman(act.actNumber)}`;

  return (
    <div className="mb-2">
      {/* Summary header — always visible */}
      <PixelMotion
        steps={4}
        duration="fast"
        whileHover={{ scale: 1.005 }}
        onClick={expanded ? onCollapse : onExpand}
        className={cn(
          "cursor-pointer px-3 py-2 border-2 transition-colors",
          expanded
            ? "border-[var(--primary)]/60 bg-[var(--surface)]"
            : "border-[var(--foreground-muted)]/20 bg-[var(--surface)]/50 hover:border-[var(--primary)]/40"
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Icon
              name={expanded ? "ui-chevron-down" : "ui-chevron-right"}
              size="xs"
              className="text-[var(--foreground-muted)] shrink-0"
            />
            <span className={cn(typo.heading, "text-[var(--primary)]")}>
              {title}
            </span>
          </div>
          <span className={cn(typo.secondary, "text-[var(--foreground-muted)] shrink-0")}>
            {act.messageCount} msgs
          </span>
        </div>

        {/* Summary text */}
        {act.summary && !expanded && (
          <p className={cn(typo.secondary, "text-[var(--foreground-muted)] mt-1 line-clamp-2")}>
            {act.summary}
          </p>
        )}

        {/* Key events strip */}
        {act.keyEvents && act.keyEvents.length > 0 && !expanded && (
          <div className={cn("flex flex-wrap gap-1 mt-1")}>
            {act.keyEvents.slice(0, 4).map((event, i) => (
              <span
                key={i}
                className={cn(
                  typo.secondary,
                  "px-1 border border-[var(--foreground-muted)]/20 text-[var(--foreground-muted)]"
                )}
              >
                {event}
              </span>
            ))}
          </div>
        )}
      </PixelMotion>

      {/* Expanded messages */}
      {expanded && (
        <div className="border-x-2 border-b-2 border-[var(--primary)]/30 px-1 py-1">
          {loading ? (
            <div className="flex items-center justify-center py-4">
              <span className={cn(typo.secondary, "text-[var(--foreground-muted)] animate-pixel-pulse")}>
                Loading act...
              </span>
            </div>
          ) : messages && renderMessages ? (
            renderMessages(messages as UIMessage[])
          ) : (
            <p className={cn(typo.secondary, "text-[var(--foreground-muted)] text-center py-4")}>
              No messages
            </p>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/components/chat/ActSummaryCard.tsx
git commit -m "feat(web): add ActSummaryCard component for collapsed act display"
```

---

### Task 7: Wire Acts into NarrativeChat

**Files:**

- Modify: `apps/web/src/components/game/NarrativeChat.tsx`

- [ ] **Step 1: Integrate useActHistory and ActSummaryCard**

In `apps/web/src/components/game/NarrativeChat.tsx`:

Add imports:

```typescript
import { useActHistory } from "@/hooks/useActHistory";
import { ActSummaryCard } from "@/components/chat/ActSummaryCard";
```

Inside the `NarrativeChat` component, after `filterNarrativeMessages`:

```typescript
// Act history for past acts
const { actSummaries, expandedActs, expandAct, collapseAct } = useActHistory(sessionId ?? "");

// Filter to only closed acts for summary cards
const closedActs = actSummaries.filter((a) => a.status === "closed");
```

In the JSX, before `<GameChatMessages>`, add:

```tsx
{
  /* Past acts — collapsed summary cards */
}
{
  closedActs.map((act) => {
    const expanded = expandedActs.get(act.actNumber);
    return (
      <ActSummaryCard
        key={act.id}
        act={act}
        expanded={!!expanded}
        loading={expanded?.loading ?? false}
        onExpand={() => expandAct(act.actNumber)}
        onCollapse={() => collapseAct(act.actNumber)}
        messages={expanded?.messages}
        renderMessages={(msgs) => (
          <GameChatMessages messages={msgs} isStreaming={false} addToolOutput={addToolOutput} />
        )}
      />
    );
  });
}
```

- [ ] **Step 2: Verify the chat view renders correctly**

Run: `cd /Users/kj/dev/mythxengine && pnpm dev --filter web`
Expected: Chat view loads. If no closed acts exist, no summary cards shown. Active act messages render as before.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/game/NarrativeChat.tsx
git commit -m "feat(web): render act summary cards above live chat in NarrativeChat"
```

---

### Task 8: Act Close API + Async Summary Generation

**Files:**

- Create: `apps/web/src/app/api/sessions/[id]/acts/active/close/route.ts`
- Create: `apps/web/src/app/api/sessions/[id]/acts/[number]/summarize/route.ts`
- Modify: `apps/web/src/hooks/use-game-chat.ts` (add frame_scene detection)

This is the most architecturally significant task. Act closing is **client-driven**: the client detects `frame_scene` in completed responses, POSTs to close, and splits its message array.

- [ ] **Step 1: Create the close endpoint**

Create `apps/web/src/app/api/sessions/[id]/acts/active/close/route.ts`:

```typescript
/**
 * POST /api/sessions/[id]/acts/active/close
 *
 * Client-driven act close. Called after streaming completes when
 * the client detects frame_scene was invoked.
 *
 * Body: { messages: UIMessage[], splitIndex: number }
 * - messages: full current message array (saved to closing act)
 * - splitIndex: index at which to split (messages before = closed act, after = new act)
 *
 * Returns: { closedAct: ActSummary, newActNumber: number }
 */

import { getActManager } from "@/lib/sqlite-tool-context";
import { getAnthropicModel } from "@/lib/ai-provider";
import { generateText } from "ai";
import { getEventBus } from "@/server/eventBus";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: sessionId } = await params;
  const { messages, splitIndex } = await req.json();

  if (!Array.isArray(messages)) {
    return Response.json({ error: "messages array required" }, { status: 400 });
  }

  const manager = getActManager();
  const active = await manager.getActiveAct(sessionId);

  if (!active) {
    return Response.json({ error: "No active act" }, { status: 404 });
  }

  // Idempotency: don't close acts with < 2 messages
  if (active.messageCount < 2 && messages.length < 2) {
    return Response.json({ error: "Act too short to close" }, { status: 409 });
  }

  // Split messages: everything up to splitIndex goes to closing act
  const closingMessages = splitIndex > 0 ? messages.slice(0, splitIndex) : messages;
  const newActMessages = splitIndex > 0 ? messages.slice(splitIndex) : [];

  // Save closing act's final messages
  await manager.saveActiveMessages(sessionId, closingMessages);

  // Close act (summary_status = 'pending')
  const { closed, opened } = await manager.closeAct(sessionId, {
    summary: "", // placeholder, generated async
  });

  // Save new act's initial messages (if any remain after split)
  if (newActMessages.length > 0) {
    await manager.saveActiveMessages(sessionId, newActMessages);
  }

  // Generate summary in background
  generateActSummary(sessionId, closed.actNumber, closingMessages).catch((err) =>
    console.error("[Act Summary] Background error:", err)
  );

  return Response.json({
    closedAct: {
      id: closed.id,
      actNumber: closed.actNumber,
      title: closed.title,
      summary: closed.summary,
      summaryStatus: "pending",
      keyEvents: closed.keyEvents,
      messageCount: closingMessages.length,
      status: "closed",
      openedAt: closed.openedAt,
      closedAt: closed.closedAt,
    },
    newActNumber: opened.actNumber,
  });
}

/**
 * Background summary generation
 */
async function generateActSummary(
  sessionId: string,
  actNumber: number,
  messages: unknown[]
): Promise<void> {
  const manager = getActManager();

  try {
    // Extract text from messages
    const textContent = messages
      .filter((m: any) => m.role === "assistant" || m.role === "user")
      .map((m: any) => {
        const parts = m.parts ?? [];
        const texts = parts.filter((p: any) => p.type === "text").map((p: any) => p.text);
        return `${m.role}: ${texts.join(" ")}`;
      })
      .join("\n");

    if (!textContent.trim()) {
      await manager.updateActSummary(actNumber, sessionId, {
        summary: "A brief scene.",
        summaryStatus: "complete",
      });
      return;
    }

    const model = getAnthropicModel();
    const { text: summaryJson } = await generateText({
      model,
      system: `You are a narrative summarizer for a tabletop RPG game. Given a transcript of game play, produce a JSON object with:
- "title": A short evocative title for this act (3-6 words)
- "summary": A 2-3 sentence narrative recap of what happened
- "keyEvents": An array of 2-5 notable events (e.g., "Met the innkeeper", "Defeated the wolves", "Found the ancient map")

Respond ONLY with valid JSON, no markdown.`,
      prompt: `Summarize this game session act:\n\n${textContent.slice(0, 8000)}`,
      maxTokens: 300,
    });

    let title: string | undefined;
    let summary = "The story continues...";
    let keyEvents: string[] = [];

    try {
      const parsed = JSON.parse(summaryJson);
      title = parsed.title;
      summary = parsed.summary ?? summary;
      keyEvents = parsed.keyEvents ?? [];
    } catch {
      summary = summaryJson.slice(0, 200);
    }

    await manager.updateActSummary(actNumber, sessionId, {
      title,
      summary,
      keyEvents,
      summaryStatus: "complete",
    });

    // Emit event for real-time client update
    const eventBus = getEventBus();
    eventBus.publish(`session:${sessionId}`, {
      id: `act-summary-${Date.now()}`,
      type: "ACT_SUMMARY_READY",
      channel: `session:${sessionId}`,
      timestamp: Date.now(),
      source: { type: "server" },
      sessionId,
      payload: { actNumber, title, summary, keyEvents },
    });
  } catch (err) {
    console.error(`[Act Summary] Failed for act ${actNumber}:`, err);
    await manager.updateActSummary(actNumber, sessionId, {
      summaryStatus: "failed",
    });
  }
}
```

- [ ] **Step 2: Create summarize retry endpoint**

Create `apps/web/src/app/api/sessions/[id]/acts/[number]/summarize/route.ts`:

```typescript
/**
 * POST /api/sessions/[id]/acts/[number]/summarize
 *
 * Retry summary generation for a closed act.
 */

import { getActManager } from "@/lib/sqlite-tool-context";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; number: string }> }
) {
  const { id: sessionId, number: numStr } = await params;
  const actNumber = parseInt(numStr, 10);

  if (isNaN(actNumber)) {
    return Response.json({ error: "Invalid act number" }, { status: 400 });
  }

  const manager = getActManager();
  const act = await manager.getAct(sessionId, actNumber);

  if (!act || act.status !== "closed") {
    return Response.json({ error: "Act not found or not closed" }, { status: 404 });
  }

  // Mark as pending and trigger re-generation
  await manager.updateActSummary(actNumber, sessionId, { summaryStatus: "pending" });

  // Import and call the same generator (defined in close route)
  // For now, return pending status — client polls or listens for event
  return Response.json({ summaryStatus: "pending" });
}
```

- [ ] **Step 3: Add frame_scene detection in useGameChat**

In `apps/web/src/hooks/use-game-chat.ts`, add a new effect after the debounced save effect that detects `frame_scene` and triggers close:

```typescript
// Detect frame_scene and trigger act close
const lastCloseRef = useRef<number>(0); // debounce rapid closes
useEffect(() => {
  if (status !== "ready" || messages.length === 0) return;

  // Find the last assistant message
  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  if (!lastAssistant?.parts) return;

  // Check if it contains a frame_scene tool call
  const hasFrameScene = lastAssistant.parts.some(
    (p) => p.type === "tool-invocation" && (p as any).toolName === "frame_scene"
  );
  if (!hasFrameScene) return;

  // Debounce: don't close within 5s of last close
  const now = Date.now();
  if (now - lastCloseRef.current < 5000) return;
  lastCloseRef.current = now;

  // Find split index: the message containing frame_scene
  const splitIndex = messages.indexOf(lastAssistant) + 1;

  // Close the act
  const closeAct = async () => {
    try {
      const res = await fetch(`/api/sessions/${sessionId}/acts/active/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages, splitIndex }),
      });
      if (res.ok) {
        const { newActNumber } = await res.json();
        // Keep only messages after the split point
        const newMessages = messages.slice(splitIndex);
        setMessages(newMessages);
        console.log(`[GameChat] Act closed, now on act ${newActNumber}`);
      }
    } catch (err) {
      console.error("[GameChat] Failed to close act:", err);
    }
  };
  closeAct();
}, [status, sessionId]); // Only on status change to 'ready'
```

- [ ] **Step 4: Add updateActSummary to ActManager**

In `packages/storage/src/managers/act-manager.ts`, add a new method and prepared statement:

Add to the stmts object in constructor:

```typescript
    updateSummary: db.prepare(
      `UPDATE acts SET title = COALESCE(?, title), summary = COALESCE(?, summary),
       key_events = COALESCE(?, key_events), summary_status = ?
       WHERE session_id = ? AND act_number = ?`
    ),
```

Add method:

```typescript
  async updateActSummary(
    actNumber: number,
    sessionId: string,
    update: { title?: string; summary?: string; keyEvents?: string[]; summaryStatus: string }
  ): Promise<void> {
    this.stmts.updateSummary.run(
      update.title ?? null,
      update.summary ?? null,
      update.keyEvents ? JSON.stringify(update.keyEvents) : null,
      update.summaryStatus,
      sessionId,
      actNumber
    );
  }
```

- [ ] **Step 5: Update closeAct to set summary_status = 'pending'**

In `act-manager.ts`, update the `closeAct` method's SQL to set `summary_status = 'pending'` when closing:

Update the `closeAct` prepared statement:

```typescript
    closeAct: db.prepare(
      "UPDATE acts SET status = 'closed', title = ?, summary = ?, key_events = ?, summary_status = 'pending', closed_at = ? WHERE id = ?"
    ),
```

- [ ] **Step 6: Verify build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build --filter @mythxengine/storage && pnpm tsgo --noEmit`
Expected: No type errors

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/app/api/sessions/\[id\]/acts/active/close/ apps/web/src/app/api/sessions/\[id\]/acts/\[number\]/summarize/ apps/web/src/hooks/use-game-chat.ts packages/storage/src/managers/act-manager.ts
git commit -m "feat: client-driven act close with async summary generation"
```

---

### Task 9: System Prompt Scene Transition Nudge

**Files:**

- Modify: `apps/web/src/app/api/chat/system-prompt.ts`
- Modify: `apps/web/src/app/api/chat/route.ts`

- [ ] **Step 1: Add actMessageCount to BuildSystemPromptOptions**

In `apps/web/src/app/api/chat/system-prompt.ts`, add to `BuildSystemPromptOptions`:

```typescript
  /** Number of messages in current active act — used for scene transition nudge */
  actMessageCount?: number;
```

- [ ] **Step 2: Add nudge logic at end of buildSystemPrompt**

Before the `return systemPrompt;` line in `buildSystemPrompt`, add:

```typescript
// 9. Scene transition nudge when act is getting long
if (options.actMessageCount && options.actMessageCount > 40 && phase === "gameplay") {
  systemPrompt += "\n\n---\n\n";
  systemPrompt += "**Scene Pacing Note:** The current scene has been running for a while. ";
  systemPrompt +=
    "Consider using `frame_scene` to transition to a new scene when narratively appropriate. ";
  systemPrompt += "This helps players track the story and keeps the pace fresh.";
}
```

- [ ] **Step 3: Pass actMessageCount from route.ts**

In `apps/web/src/app/api/chat/route.ts`, before the `buildSystemPrompt` call, add:

```typescript
// Get current act message count for scene transition nudge
let actMessageCount: number | undefined;
try {
  const actManager = getActManager();
  const active = await actManager.getActiveAct(sessionId);
  actMessageCount = active?.messageCount;
} catch {
  // Act system not initialized yet — no nudge
}
```

Then pass it to `buildSystemPrompt`:

```typescript
const systemPrompt = await buildSystemPrompt({
  sessionId,
  worldPackId,
  phase,
  tone,
  playMode,
  sessionSnapshot,
  worldSummary: worldSummaryMarkdown,
  actMessageCount,
});
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/api/chat/system-prompt.ts apps/web/src/app/api/chat/route.ts
git commit -m "feat(api): add scene transition nudge when act exceeds 40 messages"
```

---

### Task 10: Integration Test & Migration

**Files:**

- Modify: `apps/web/src/hooks/use-game-chat.ts` (migration logic)

- [ ] **Step 1: Add localStorage → server migration in useGameChat**

In the restore effect in `use-game-chat.ts`, after successfully loading from server, add migration logic. When server has no messages but localStorage does, migrate:

The current restore logic already handles this — it tries server first, falls back to localStorage. We need to additionally push localStorage data to the server on fallback:

```typescript
// Fallback: try localStorage (for migration of old sessions)
const saved = loadChatHistory(sessionId);
if (saved && saved.length > 0) {
  setMessages(saved);
  // Migrate to server
  saveChatToServer(sessionId, saved).then(() => {
    // Clear localStorage after successful migration
    try {
      localStorage.removeItem(STORAGE_PREFIX + sessionId);
    } catch {}
  });
}
```

- [ ] **Step 2: Manual integration test**

1. Start the dev server: `pnpm dev --filter web`
2. Open a session with existing localStorage chat history
3. Verify messages load from localStorage and migrate to server
4. Refresh the page — messages should now load from server
5. Start a new session — Act 1 should auto-create
6. Play enough turns to test the save cycle
7. Verify `/api/sessions/<id>/acts` returns act summaries

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/hooks/use-game-chat.ts
git commit -m "feat(web): add localStorage to server migration for existing sessions"
```

---

### Task 11: Build Verification & Type Check

- [ ] **Step 1: Full build**

Run: `cd /Users/kj/dev/mythxengine && pnpm build`
Expected: All packages build successfully

- [ ] **Step 2: Type check**

Run: `cd /Users/kj/dev/mythxengine && pnpm tsgo --noEmit`
Expected: No type errors

- [ ] **Step 3: Run all tests**

Run: `cd /Users/kj/dev/mythxengine && pnpm test`
Expected: All tests pass, including new ActManager tests

- [ ] **Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix: resolve build/type issues from act-scoped chat implementation"
```
