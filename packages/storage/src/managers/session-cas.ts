/**
 * The compare-and-set retry shared by every session manager (#707).
 *
 * Both backends need the same loop — drop the snapshot, re-read, re-apply,
 * write conditionally, retry if someone committed first — and it is the
 * loop that keeps concurrent writers from losing each other's work. Two
 * copies of it in one package is two chances for the next edit to land on
 * only one of them.
 */

import type { SessionState } from "@mythxengine/types";
import { StaleSessionError } from "@mythxengine/types";

/**
 * How many times to re-read and re-apply before giving up. A conflict
 * means another writer committed, so a retry starts from their state and
 * makes progress; a run of five losses in a row is contention worth
 * surfacing rather than spinning on.
 */
export const MUTATE_ATTEMPTS = 5;

/** The manager surface the retry drives. */
export interface CasTarget {
  invalidate(sessionId: string): void;
  get(sessionId: string): Promise<SessionState | null>;
  save(state: SessionState): Promise<void>;
}

/**
 * Apply `change` to the current state under compare-and-set.
 *
 * `change` may run more than once, so it must edit the state it is handed
 * (or return one derived from it) and must not depend on anything read
 * before the call.
 *
 * @returns the committed state, or null if the session does not exist.
 * @throws {StaleSessionError} if it loses every attempt.
 */
export async function mutateWithRetry(
  target: CasTarget,
  sessionId: string,
  change: (state: SessionState) => SessionState | void | Promise<SessionState | void>
): Promise<SessionState | null> {
  for (let attempt = 0; attempt < MUTATE_ATTEMPTS; attempt++) {
    // Always start from storage: a retry exists precisely because the
    // snapshot we had was superseded.
    target.invalidate(sessionId);
    const current = await target.get(sessionId);
    if (!current) return null;

    const next = (await change(current)) ?? current;
    try {
      await target.save(next);
      return next;
    } catch (err) {
      if (err instanceof StaleSessionError) continue;
      throw err;
    }
  }
  throw new StaleSessionError(sessionId);
}
