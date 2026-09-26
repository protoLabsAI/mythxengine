/**
 * SQLite-backed session manager
 *
 * Implements ISessionManager against the shared database. The database is
 * open to more than one writer at a time — the web app and the MCP server
 * are separate processes, and the web app itself services concurrent
 * requests — so this manager treats "the state I read a moment ago" as a
 * claim to be checked, not a fact.
 *
 * Every row carries a `revision` that advances on each committed write.
 *
 * - Reads compare the cached snapshot against the stored revision, so a
 *   write committed elsewhere is picked up and a deleted session stops
 *   being served from memory.
 * - Writes are conditional on the revision they were derived from. A save
 *   built on a superseded read is refused (StaleSessionError) instead of
 *   overwriting the write that beat it, and a save against a deleted row
 *   is refused (SessionDeletedError) instead of recreating the game.
 *
 * The cache is kept, not dropped: within one process, `get()` returns the
 * same object to every caller, which is what lets a tool read a session,
 * mutate it in place, and save it while other tools in the same turn see
 * the change. Removing the cache would trade this bug for lost updates
 * between tools. Revalidation keeps that identity while making it honest.
 */

import type { Database, Statement } from "../sqlite/connection.js";
import type { SessionState, ISessionManager } from "@mythxengine/types";
import {
  createEmptySession,
  SessionAlreadyExistsError,
  SessionDeletedError,
  StaleSessionError,
} from "@mythxengine/types";
import { mutateWithRetry } from "./session-cas.js";
import { SnapshotRevisions } from "./snapshot-revisions.js";

interface CacheEntry {
  /** The live snapshot handed to callers. */
  state: SessionState;
  /** The stored revision `state` was read at (or written as). */
  revision: number;
}

/** A durable frame-operation lease that must still own the session write. */
export interface SessionWriteFence {
  sessionId: string;
  operationId: string;
  ownerToken: string;
}

export class SessionWriteFenceError extends Error {
  constructor(sessionId: string) {
    super(`Frame operation no longer owns the write lease for session ${sessionId}.`);
    this.name = "SessionWriteFenceError";
  }
}

export class SqliteSessionManager implements ISessionManager {
  private cache = new Map<string, CacheEntry>();
  private revisions = new SnapshotRevisions<number>();
  private stmts: {
    get: Statement;
    revision: Statement;
    insert: Statement;
    update: Statement;
    updateFenced: Statement;
    fence: Statement;
    del: Statement;
    delFenced: Statement;
    list: Statement;
  };

  constructor(db: Database) {
    this.stmts = {
      get: db.prepare("SELECT state, revision FROM sessions WHERE id = ?"),
      revision: db.prepare("SELECT revision FROM sessions WHERE id = ?"),
      insert: db.prepare(`
        INSERT INTO sessions (id, name, world_pack_id, state, revision, created_at, updated_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `),
      // Conditional on the revision the caller read. Zero changed rows
      // means somebody else got there first, or the row is gone.
      update: db.prepare(`
        UPDATE sessions
           SET name = ?, world_pack_id = ?, state = ?, revision = revision + 1, updated_at = ?
         WHERE id = ? AND revision = ?
      `),
      // The ownership predicate and state write are one SQLite statement.
      // A paused worker therefore cannot resume after its lease was fenced.
      updateFenced: db.prepare(`
        UPDATE sessions
           SET name = ?, world_pack_id = ?, state = ?, revision = revision + 1, updated_at = ?
         WHERE id = ? AND revision = ?
           AND EXISTS (
             SELECT 1 FROM frame_session_locks
              WHERE session_id = ? AND operation_id = ? AND owner_token = ? AND status = 'active'
           )
      `),
      fence: db.prepare(`
        SELECT 1 AS held FROM frame_session_locks
         WHERE session_id = ? AND operation_id = ? AND owner_token = ? AND status = 'active'
      `),
      del: db.prepare("DELETE FROM sessions WHERE id = ?"),
      delFenced: db.prepare(`
        DELETE FROM sessions WHERE id = ?
          AND EXISTS (
            SELECT 1 FROM frame_session_locks
             WHERE session_id = ? AND operation_id = ? AND owner_token = ? AND status = 'active'
          )
      `),
      list: db.prepare("SELECT id FROM sessions ORDER BY updated_at DESC"),
    };
  }

  async get(sessionId: string): Promise<SessionState | null> {
    const cached = this.cache.get(sessionId);

    // A cheap primary-key read of one integer decides whether the cached
    // snapshot is still the truth. It is not free, but serving a session
    // that another process has since changed or deleted is worse.
    if (cached) {
      const row = this.stmts.revision.get(sessionId) as { revision: number } | undefined | null;
      if (row == null) {
        this.cache.delete(sessionId);
        return null;
      }
      if (Number(row.revision) === cached.revision) return cached.state;
      this.cache.delete(sessionId);
    }

    const row = this.stmts.get.get(sessionId) as
      | { state: string; revision: number }
      | undefined
      | null;
    if (row == null) return null;

    const state = JSON.parse(row.state) as SessionState;
    this.revisions.set(state, Number(row.revision));
    this.cache.set(sessionId, { state, revision: Number(row.revision) });
    return state;
  }

  async getOrCreate(sessionId: string, name?: string): Promise<SessionState> {
    const existing = await this.get(sessionId);
    if (existing) return existing;

    const session = createEmptySession(sessionId, name ?? sessionId);
    try {
      await this.create(session);
      // The cached copy, not the local one — callers that mutate the
      // result in place must be touching the object `get()` will hand
      // the next reader.
      return this.cache.get(sessionId)?.state ?? session;
    } catch (err) {
      // Another writer created it between the read and the insert. Their
      // session is as good as ours and it is already committed.
      if (err instanceof SessionAlreadyExistsError) {
        const raced = await this.get(sessionId);
        if (raced) return raced;
      }
      throw err;
    }
  }

  async create(state: SessionState): Promise<void> {
    const stamped = this.stamp(state);
    const id = stamped.metadata.id;

    try {
      this.stmts.insert.run(
        id,
        stamped.metadata.name,
        stamped.worldPackId ?? null,
        JSON.stringify(stamped),
        stamped.metadata.createdAt,
        stamped.metadata.updatedAt
      );
    } catch (err) {
      // The primary key is what makes this exclusive — checking for the
      // row first would leave a window for two creators to both pass.
      if (isUniqueViolation(err)) throw new SessionAlreadyExistsError(id);
      throw err;
    }

    this.revisions.set(state, 1);
    this.revisions.set(stamped, 1);
    this.cache.set(id, { state: stamped, revision: 1 });
  }

  async save(state: SessionState): Promise<void> {
    return this.saveAtRevision(state, this.revisions.get(state));
  }

  /** Persist only while the named durable frame operation still owns the lease. */
  async saveFenced(state: SessionState, fence: SessionWriteFence): Promise<void> {
    if (state.metadata.id !== fence.sessionId) throw new SessionWriteFenceError(fence.sessionId);
    return this.saveAtRevision(state, this.revisions.get(state), fence);
  }

  private async saveAtRevision(
    state: SessionState,
    revision: number | undefined,
    fence?: SessionWriteFence
  ): Promise<void> {
    const id = state.metadata.id;

    if (revision === undefined) {
      // No read token: this is a detached/foreign snapshot, or no read
      // ever happened. The latest cache revision cannot establish what
      // this object was derived from. Creating belongs to create().
      const current = this.stmts.revision.get(id) as { revision: number } | undefined | null;
      throw current == null ? new SessionDeletedError(id) : new StaleSessionError(id);
    }

    const stamped = this.stamp(state);
    const common = [
      stamped.metadata.name,
      stamped.worldPackId ?? null,
      JSON.stringify(stamped),
      stamped.metadata.updatedAt,
      id,
      revision,
    ];
    const result = fence
      ? this.stmts.updateFenced.run(...common, fence.sessionId, fence.operationId, fence.ownerToken)
      : this.stmts.update.run(...common);

    if (Number(result.changes) === 0) {
      // Drop the snapshot either way: it is no longer a view of anything
      // committed, and the next read must go to storage.
      this.cache.delete(id);
      if (fence && !this.stmts.fence.get(fence.sessionId, fence.operationId, fence.ownerToken)) {
        throw new SessionWriteFenceError(fence.sessionId);
      }
      const current = this.stmts.revision.get(id) as { revision: number } | undefined | null;
      throw current == null ? new SessionDeletedError(id) : new StaleSessionError(id);
    }

    this.revisions.set(state, revision + 1);
    this.revisions.set(stamped, revision + 1);
    this.cache.set(id, { state: stamped, revision: revision + 1 });
  }

  async mutate(
    sessionId: string,
    change: (state: SessionState) => SessionState | void | Promise<SessionState | void>
  ): Promise<SessionState | null> {
    return mutateWithRetry(this, sessionId, change, (read) => {
      const revision = this.revisions.get(read);
      return (next) => this.saveAtRevision(next, revision);
    });
  }

  /** Compare-and-set mutation whose eventual UPDATE is fenced atomically. */
  async mutateFenced(
    sessionId: string,
    fence: SessionWriteFence,
    change: (state: SessionState) => SessionState | void | Promise<SessionState | void>
  ): Promise<SessionState | null> {
    if (sessionId !== fence.sessionId) throw new SessionWriteFenceError(fence.sessionId);
    return mutateWithRetry(this, sessionId, change, (read) => {
      const revision = this.revisions.get(read);
      return (next) => this.saveAtRevision(next, revision, fence);
    });
  }

  async delete(sessionId: string): Promise<void> {
    this.cache.delete(sessionId);
    this.stmts.del.run(sessionId);
  }

  async deleteFenced(sessionId: string, fence: SessionWriteFence): Promise<void> {
    if (sessionId !== fence.sessionId) throw new SessionWriteFenceError(fence.sessionId);
    this.cache.delete(sessionId);
    const result = this.stmts.delFenced.run(
      sessionId,
      fence.sessionId,
      fence.operationId,
      fence.ownerToken
    );
    if (Number(result.changes) !== 1) throw new SessionWriteFenceError(fence.sessionId);
  }

  async list(): Promise<string[]> {
    const rows = this.stmts.list.all() as Array<{ id: string }>;
    return rows.map((r) => r.id);
  }

  invalidate(sessionId?: string): void {
    if (sessionId === undefined) this.cache.clear();
    else this.cache.delete(sessionId);
  }

  /**
   * Drop the cached snapshot of `sessionId` and revoke every read token this
   * manager has issued for it, so no holder of the old object — or a spread
   * of it — can save it (#832). For a tool that may have half-mutated the
   * shared snapshot and then failed. Not part of `invalidate()`: `mutate()`
   * invalidates on every attempt, and revoking there would stale every
   * in-flight writer.
   */
  discard(sessionId: string): void {
    this.cache.delete(sessionId);
    this.revisions.revoke(sessionId);
  }

  clearCache(): void {
    this.cache.clear();
  }

  /** Copy with a fresh `updatedAt` — never mutates the caller's object. */
  private stamp(state: SessionState): SessionState {
    return {
      ...state,
      metadata: { ...state.metadata, updatedAt: new Date().toISOString() },
    };
  }
}

/**
 * Both drivers surface a primary-key collision as a SQLITE_CONSTRAINT
 * error, but neither exposes a stable code through our minimal Statement
 * surface, so the message is what we have to match on.
 */
function isUniqueViolation(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_PRIMARYKEY|constraint failed: sessions\.id/i.test(
    message
  );
}
