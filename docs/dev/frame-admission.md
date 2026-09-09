# Frame request admission

Both frame mutation endpoints identify the state the player acted on:

- `POST /api/sessions/:id/frame/turn` takes `{ "text": "Look around", "expectedTurn": 3 }`.
- `POST /api/sessions/:id/frame/push` takes `{ "frameId": "the-displayed-frame-id" }`.

The turn number is the current displayed frame's `turn`, including zero for a
new session. The client sends the current frame ID when pushing. Missing or
invalid fields return 400; unknown sessions return 404. Whitespace-only intent
is invalid. Unknown request fields are rejected.

The two routes share one process-level admission guard. While a turn or push
owns a session, another frame mutation returns 409 with `code: "FRAME_BUSY"`
before any executor or push handler runs. Other sessions can proceed. Ownership
is released after success or error and shared across separately bundled routes
and development module reloads.

After admission, a turn whose expected number differs from persisted `frameTurn`
returns 409 with `code: "FRAME_STALE"`. A push whose frame ID no longer matches
the latest resolution returns 409 before spending stress or consuming RNG.
The client should refresh obsolete state before another action. It must not
automatically replay a failed mutating request.

## Scope and remaining reliability work

This guards the frame HTTP surface in a single server process. It does not
serialize `/api/chat`, MCP tools, other processes or tools within one model step.
It is not a durable idempotency ledger: if a tool commits and the model later
fails, the frame number can remain unchanged while game state has changed.
Similarly, a hung executor retains admission until it settles; there is no
lease-expiry takeover that could start a second mutation beside a live one.

[Issue #665](https://github.com/protoLabsAI/mythxengine/issues/665) owns durable
request status, cancellation, deduplication and recovery of already-applied
effects. Correct cancellation requires that recovery contract; aborting an HTTP
request cannot imply rollback of SQLite tool effects.

## Verification

`admission.test.ts` exercises the actual turn/push route functions with blocked
executor boundaries: same-session overlaps, both cross-route directions,
independent sessions, failure release, module reloads, stale revisions, initial
turn zero and strict input validation. `push.test.ts` runs the real deterministic
push against cloned persistence snapshots and verifies a stale frame changes
neither stress nor RNG.

These tests use no model calls, credentials, network service or saved campaign.
