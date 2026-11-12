/**
 * File-based session manager
 *
 * Directory layout:
 *   sessions/<session-id>/state.json
 *   sessions/index.json (manifest for fast listing)
 *
 * Concurrency: like the SQLite manager (see sqlite-session-manager.ts and
 * #707), reads revalidate and writes are conditional, so a snapshot that
 * has gone stale is refused rather than written over the change that beat
 * it. The revision token here is the state file's size and modification
 * time rather than a stored counter, which is coarser: two writes landing
 * within the same filesystem timestamp tick at exactly the same length are
 * indistinguishable. That is adequate for the single-process use this
 * backend has, and it is why the shared database — not this — is what the
 * web app and MCP server run against.
 */

import { readFile, readdir, rm, stat } from "fs/promises";
import { join } from "path";
import type { SessionState, ISessionManager } from "@mythxengine/types";
import {
  createEmptySession,
  SessionAlreadyExistsError,
  SessionDeletedError,
  StaleSessionError,
} from "@mythxengine/types";
import { mutateWithRetry } from "./session-cas.js";
import { SnapshotRevisions } from "./snapshot-revisions.js";
import { atomicWriteJSON } from "../utils/atomic-write.js";
import { ensureDir } from "../utils/ensure-dir.js";

/** Size and mtime of the state file a snapshot was read from. */
type Revision = string;

interface CacheEntry {
  state: SessionState;
  revision: Revision;
}

export class FileSessionManager implements ISessionManager {
  private cache = new Map<string, CacheEntry>();
  private revisions = new SnapshotRevisions<Revision>();
  private sessionsDir: string;

  constructor(rootDir: string) {
    this.sessionsDir = join(rootDir, "sessions");
  }

  private sessionDir(sessionId: string): string {
    return join(this.sessionsDir, sessionId);
  }

  private statePath(sessionId: string): string {
    return join(this.sessionDir(sessionId), "state.json");
  }

  /** Current revision token, or null when the session is not on disk. */
  private async revisionOf(sessionId: string): Promise<Revision | null> {
    try {
      const info = await stat(this.statePath(sessionId));
      return `${info.size}:${info.mtimeMs}`;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async get(sessionId: string): Promise<SessionState | null> {
    const cached = this.cache.get(sessionId);
    if (cached) {
      const revision = await this.revisionOf(sessionId);
      if (revision === null) {
        this.cache.delete(sessionId);
        return null;
      }
      if (revision === cached.revision) return cached.state;
      this.cache.delete(sessionId);
    }

    try {
      const content = await readFile(this.statePath(sessionId), "utf-8");
      const revision = await this.revisionOf(sessionId);
      if (revision === null) return null;
      const state = JSON.parse(content) as SessionState;
      this.revisions.set(state, revision);
      this.cache.set(sessionId, { state, revision });
      return state;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async getOrCreate(sessionId: string, name?: string): Promise<SessionState> {
    const existing = await this.get(sessionId);
    if (existing) return existing;

    const session = createEmptySession(sessionId, name ?? sessionId);
    await this.create(session);
    return this.cache.get(sessionId)?.state ?? session;
  }

  async create(state: SessionState): Promise<void> {
    const id = state.metadata.id;
    if ((await this.revisionOf(id)) !== null) throw new SessionAlreadyExistsError(id);
    await this.write(state);
  }

  async save(state: SessionState): Promise<void> {
    return this.saveAtRevision(state, this.revisions.get(state));
  }

  private async saveAtRevision(state: SessionState, revision: Revision | undefined): Promise<void> {
    const id = state.metadata.id;
    const current = await this.revisionOf(id);

    if (revision === undefined) {
      // No revision to write against — creating is `create()`'s job, and
      // a snapshot from elsewhere must not overwrite unseen state.
      throw current === null ? new SessionDeletedError(id) : new StaleSessionError(id);
    }
    if (current === null) {
      this.cache.delete(id);
      throw new SessionDeletedError(id);
    }
    if (current !== revision) {
      this.cache.delete(id);
      throw new StaleSessionError(id);
    }

    await this.write(state);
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

  async delete(sessionId: string): Promise<void> {
    this.cache.delete(sessionId);
    try {
      await rm(this.sessionDir(sessionId), { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  async list(): Promise<string[]> {
    try {
      await ensureDir(this.sessionsDir);
      const entries = await readdir(this.sessionsDir, { withFileTypes: true });
      const ids: string[] = [];
      for (const entry of entries) {
        if (entry.isDirectory()) {
          // Verify state.json exists
          try {
            await readFile(join(this.sessionsDir, entry.name, "state.json"), "utf-8");
            ids.push(entry.name);
          } catch {
            // Skip directories without state.json
          }
        }
      }
      return ids;
    } catch {
      return [];
    }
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

  /** Stamp, persist, and take the resulting file as the new revision. */
  private async write(state: SessionState): Promise<void> {
    const id = state.metadata.id;
    const stamped: SessionState = {
      ...state,
      metadata: { ...state.metadata, updatedAt: new Date().toISOString() },
    };

    await ensureDir(this.sessionDir(id));
    await atomicWriteJSON(this.statePath(id), stamped);

    const revision = await this.revisionOf(id);
    if (revision === null) throw new SessionDeletedError(id);
    this.revisions.set(state, revision);
    this.revisions.set(stamped, revision);
    this.cache.set(id, { state: stamped, revision });
  }
}
