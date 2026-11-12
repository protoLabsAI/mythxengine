/**
 * A map-backed ISessionManager for tool tests.
 *
 * Tools tests used to hand-roll this object inline, once per file. That
 * is how a dozen doubles ended up with a `save()` that could never fail:
 * a fake permissive enough to accept any write cannot show you a tool
 * that writes a stale one. This one enforces the same contract the real
 * managers do — creation is separate from update, a save built on a
 * superseded read is refused, and a deleted session is not resurrected —
 * so a tool that gets it wrong fails here rather than in play.
 *
 * The backing map is the caller's, so tests can still seed and inspect it
 * directly. Writing to it behind the manager's back is exactly the
 * "somebody else committed first" case, and reads pick that up.
 */

import { vi } from "vitest";
import type { ISessionManager, SessionState } from "@mythxengine/types";
import {
  createEmptySession,
  SessionAlreadyExistsError,
  SessionDeletedError,
  StaleSessionError,
} from "@mythxengine/types";

export interface SessionManagerDoubleOptions {
  /** Builds the state `getOrCreate` inserts for an unknown id. */
  createSession?: (sessionId: string, name?: string) => SessionState;
}

export function createSessionManagerDouble(
  sessions: Map<string, SessionState>,
  options: SessionManagerDoubleOptions = {}
): ISessionManager {
  const createSession =
    options.createSession ?? ((id: string, name?: string) => createEmptySession(id, name ?? id));

  // The snapshot each id was last handed out at. Identity is the revision
  // token: if the map no longer holds the object we served, something
  // else replaced it.
  const served = new Map<string, SessionState>();

  const read = (id: string): SessionState | null => {
    const state = sessions.get(id);
    if (!state) {
      served.delete(id);
      return null;
    }
    served.set(id, state);
    return state;
  };

  const write = (state: SessionState): void => {
    const id = state.metadata.id;
    const stored = sessions.get(id);
    if (stored === undefined) throw new SessionDeletedError(id);
    if (served.get(id) !== stored) throw new StaleSessionError(id);
    sessions.set(id, state);
    served.set(id, state);
  };

  const manager: ISessionManager = {
    get: vi.fn(async (id: string) => read(id)),

    getOrCreate: vi.fn(async (id: string, name?: string) => {
      const existing = read(id);
      if (existing) return existing;
      const created = createSession(id, name);
      sessions.set(id, created);
      served.set(id, created);
      return created;
    }),

    create: vi.fn(async (state: SessionState) => {
      const id = state.metadata.id;
      if (sessions.has(id)) throw new SessionAlreadyExistsError(id);
      sessions.set(id, state);
      served.set(id, state);
    }),

    save: vi.fn(async (state: SessionState) => {
      const id = state.metadata.id;
      if (!served.has(id)) {
        throw sessions.has(id) ? new StaleSessionError(id) : new SessionDeletedError(id);
      }
      write(state);
    }),

    mutate: vi.fn(async (id: string, change) => {
      served.delete(id);
      const current = read(id);
      if (!current) return null;
      const next = (await change(current)) ?? current;
      write(next);
      return next;
    }),

    delete: vi.fn(async (id: string) => {
      served.delete(id);
      sessions.delete(id);
    }),

    list: vi.fn(async () => Array.from(sessions.keys())),

    invalidate: vi.fn((id?: string) => {
      if (id === undefined) served.clear();
      else served.delete(id);
    }),

    // Forgetting what was served makes every holder's next save stale,
    // which is the revocation the real managers do with read tokens.
    discard: vi.fn((id: string) => {
      served.delete(id);
    }),
  };

  return manager;
}
