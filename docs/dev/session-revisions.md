# Session revisions

Sessions live in one SQLite database that more than one writer touches.
The web app and the MCP server are separate processes on the same file,
and the web app services concurrent requests of its own. "Nothing else
has written since I read this" was never a safe assumption; now the
storage layer stops making it.

Every session row carries a `revision` that advances on each committed
write. Reads check it. Writes are conditional on it.

## What each operation promises

| Call                          | Promise                                                                                                                                                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get(id)`                     | Serves the stored revision. A change committed elsewhere is picked up; a deleted session returns `null` rather than a cached ghost.                                                                                 |
| `create(state)`               | Inserts a session that does not exist. Throws `SessionAlreadyExistsError` if the id is taken — the primary key decides, so two concurrent creators cannot both win.                                                 |
| `save(state)`                 | Updates a session **this manager has read**, conditional on the revision it was read at. Throws `StaleSessionError` if another writer committed first, `SessionDeletedError` if the session is gone. Never inserts. |
| `mutate(id, change)`          | Compare-and-set. Re-reads, applies `change`, writes conditionally, and retries if a concurrent write intervenes. Returns the committed state, or `null` if the session does not exist.                              |
| `saveFenced` / `mutateFenced` | SQLite-only frame-operation variants. The revision and current operation ID/owner/status must all match in the same write statement, so an expired worker cannot commit after its lease is rotated.                 |
| `invalidate(id?)`             | Drops a cached snapshot. Needed after a write that bypassed this manager.                                                                                                                                           |
| `discard(id)`                 | Drops the cached snapshot **and** revokes the read token of every snapshot of it served so far, so no holder can save it. For a tool that failed after mutating the shared object; see below.                       |

## Choosing between `save` and `mutate`

`save()` is right when the read and the write are close together —
almost every tool handler, which reads a session, changes a field, and
writes it back within the same call.

The expected revision belongs to the snapshot, not the manager's latest cache
entry. A manager-local symbol carries an immutable read token through object
spreads. Saving replaces the token on the saved object and cached copy; earlier
spreads keep the old token and fail if another save has won. Repeated in-place
tool saves still work. Tokens never enter JSON or the persisted session schema.
`structuredClone`, JSON round trips, or rebuilding a session from individual
fields discard the token: `save()` refuses these copies even if this manager
has a current cache entry. Use `mutate()` to construct detached replacements.

`mutate()` is right when meaningful time passes in between, because the
snapshot you started from is the least reliable thing in the room by the
time you commit. The frame turn executor is the clearest case: a model
call and every tool it decided to make sit between reading the session
and appending the finished frame. `mutate()` re-reads and re-appends, so
a beat written by another writer during the turn stays in the history
instead of being overwritten by a snapshot from minutes ago.

`change` may run more than once. Edit the state you are handed, or return
a replacement derived from it; do not close over state read before the
call, and do not do anything outside the session that you would not want
repeated.

Each attempt captures its revision before calling `change`, then supplies a
detached draft. An async callback cannot leak uncommitted edits into the live
cache, and a concurrent save through the same manager cannot advance the
attempt's expected revision. Returning a spread or deep clone is supported;
changing the session ID is refused.

Frame pushes execute `push_roll` once, then retry only the frame/history update
through `mutate()`. The update uses the latest frame and party state, preserving
art or unrelated state committed during the tool call. A changed current frame
is rejected rather than replaced. Mechanical effects already committed by the
tool are not rolled back if the later frame update fails; #665 owns durable
partial-effect recovery.

## Why the cache is still there

`get()` returns the same object to every caller within a process. That is
load-bearing: a tool reads a session, mutates it in place, and saves it
while other tools in the same turn see the change. Dropping the cache
would trade stale reads for lost updates between tools in a single turn.

So the cache stays and revalidates instead. One primary-key read of a
single integer decides whether the snapshot is still current; identity is
preserved when it is, and the snapshot is replaced when it is not.

## When a tool fails after mutating

Sharing the object has one failure mode. A tool that mutates the live
session and then throws before saving leaves its half-applied change in
the object every other caller holds. Dropping the cache entry
(`invalidate`) only protects the _next_ reader: a tool running
concurrently that already holds the object still carries a valid read
token, so its revision-checked save would succeed and write the failed
tool's change (#832).

So every tool boundary (`runToolHandler`, `dropSessionSnapshot`, the
legacy MCP `withSnapshotDrop`) calls `discard(id)` on a throw instead. It
drops the cache entry and advances the session's discard epoch, which every
read token carries. Every token issued for that session before the discard
— the shared object, spreads of it, a caller's pre-save object — stops
naming a revision, so `save()` of any of them throws a retryable
`StaleSessionError`. A fresh `get()` after the discard reads from storage
and is saveable as usual.

`discard` is deliberately not `invalidate`: `mutate()` invalidates on every
attempt, and revoking there would stale every in-flight writer. It also
leaves an in-flight `mutate()` alone — that works on a detached draft with
its revision captured up front, so it cannot carry the phantom.

This is a backstop. A concurrent sibling still loses its write and must
retry, so a handler should finish everything that can fail before it
mutates the session. Revocation is per manager: another process never
shared the object, and its snapshot is guarded by the stored revision.

## Writes that bypass a manager

Raw SQL against `sessions` leaves every cached manager holding a snapshot
of a row that no longer exists. Revalidation means those managers stop
_serving_ it, and `save()` refuses to write it back — a deleted game does
not reappear. Callers that delete rows directly should still call
`invalidate()` for the ids they removed, so the memory is released and
the intent is visible at the call site. The world-pack cascade delete
(`DELETE /api/worlds/[worldId]?cascade=true`) does this.

## What this does not do

- **Ordinary revision writes are not a lock.** Two writers still race; one of
  them now loses loudly instead of silently winning twice. Admitted frame
  operations additionally use the fenced variants above.
- **It is not a transaction across a turn.** Tool mutations still commit
  before the frame that describes them. A refused save does not roll back
  what already landed. The [frame request ledger](./frame-request-ledger.md)
  records operation identity and quarantines uncertain effects.
- **It does not serialize every writer.** The frame ledger serializes frame
  turns across processes; chat and direct MCP mutations remain outside it.

## Tests

- `packages/storage/src/__tests__/contracts/session-manager.contract.ts` —
  the contract both managers satisfy.
- `packages/storage/src/__tests__/sqlite-session-concurrency.test.ts` —
  two managers over one temp database: overlapping writes, stale saves,
  same-manager copied snapshots, detached draft isolation, raw deletion,
  resurrection, and `mutate()` convergence.
- `packages/mcp-server/src/__tests__/tool-throw-session.test.ts` — a tool
  that mutates and throws leaves nothing for the next reader, and a tool
  running concurrently on the same object gets `StaleSessionError` rather
  than saving the phantom change.
- `apps/web/src/server/frames/__tests__/push.test.ts` — real SQLite interleavings
  during tool completion and frame commit preserve art and spend stress/RNG once.
- `apps/web/src/app/api/worlds/__tests__/pack-routes.test.ts` — a
  cascaded session stays deleted for a manager that had it cached.

The file-backed manager satisfies the same contract using the state
file's size and modification time as its revision token. That is coarser
than a stored counter and is adequate for the single-process use that
backend has — which is why the shared database, not the filesystem, is
what the web app and MCP server run against.
