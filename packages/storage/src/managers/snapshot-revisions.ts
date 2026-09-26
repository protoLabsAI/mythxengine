import type { SessionState } from "@mythxengine/types";

/**
 * A manager-owned read token travels with object spreads, but never JSON.
 * Each save replaces the token, so an earlier spread keeps its own revision.
 * Deep/serialized copies lose it and must be edited through mutate() instead.
 *
 * Tokens also carry the session's discard epoch. `revoke()` advances it, so
 * every token issued for that session before the call — on the cached object,
 * on spreads of it, on a caller's pre-save object — stops naming a revision
 * (#832). A snapshot a failed tool may have half-mutated can then no longer
 * be saved by anyone holding it; they get a retryable StaleSessionError.
 */
export class SnapshotRevisions<Revision> {
  private readonly key = Symbol("session read revision");
  private readonly epochs = new Map<string, number>();

  get(state: SessionState): Revision | undefined {
    const token = (state as SessionState & { [key: symbol]: ReadToken<Revision> })[this.key];
    if (token?.sessionId !== state.metadata.id) return undefined;
    if (token.epoch !== this.epochOf(token.sessionId)) return undefined;
    return token.revision;
  }

  set(state: SessionState, revision: Revision): void {
    const sessionId = state.metadata.id;
    Object.defineProperty(state, this.key, {
      value: Object.freeze({ sessionId, revision, epoch: this.epochOf(sessionId) }),
      enumerable: true,
      configurable: true,
    });
  }

  /** Invalidate every token issued so far for `sessionId`. */
  revoke(sessionId: string): void {
    this.epochs.set(sessionId, this.epochOf(sessionId) + 1);
  }

  private epochOf(sessionId: string): number {
    return this.epochs.get(sessionId) ?? 0;
  }
}

interface ReadToken<Revision> {
  readonly sessionId: string;
  readonly revision: Revision;
  readonly epoch: number;
}
