import type { SessionState } from "@mythxengine/types";

/**
 * A manager-owned read token travels with object spreads, but never JSON.
 * Each save replaces the token, so an earlier spread keeps its own revision.
 * Deep/serialized copies lose it and must be edited through mutate() instead.
 */
export class SnapshotRevisions<Revision> {
  private readonly key = Symbol("session read revision");

  get(state: SessionState): Revision | undefined {
    const token = (state as SessionState & { [key: symbol]: ReadToken<Revision> })[this.key];
    return token?.sessionId === state.metadata.id ? token.revision : undefined;
  }

  set(state: SessionState, revision: Revision): void {
    Object.defineProperty(state, this.key, {
      value: Object.freeze({ sessionId: state.metadata.id, revision }),
      enumerable: true,
      configurable: true,
    });
  }
}

interface ReadToken<Revision> {
  readonly sessionId: string;
  readonly revision: Revision;
}
