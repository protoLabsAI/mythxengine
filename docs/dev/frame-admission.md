# Frame request admission

Both frame mutation endpoints identify the state the player acted on:

- `POST /api/sessions/:id/frame/turn` takes
  `{ "requestId": "<uuid>", "text": "Look around", "expectedTurn": 3 }` for a
  player turn, or `{ "requestId": "<uuid>", "opening": true, "expectedTurn": 0 }`
  for the session's opening turn. The opening turn is server-driven: the GM
  reads the server's own opening prompt, and the committed frame carries no
  player line.
- `POST /api/sessions/:id/frame/push` takes `{ "frameId": "the-displayed-frame-id" }`.

The turn number is the current displayed frame's `turn`, including zero for a
new session. The client sends the current frame ID when pushing. Missing or
invalid fields return 400; unknown sessions return 404. Whitespace-only intent
is invalid. Unknown request fields are rejected. A turn body carries exactly
one of `text` or `opening: true` (neither, or both, is a 400), and the opening
turn takes no `actionId` (400).

Turns first enter the durable SQLite request ledger described in
[Frame Request Ledger](./frame-request-ledger.md). It supplies a bounded FIFO
queue and a cross-process session lock shared with deterministic pushes. The
turn and push routes retain their process-level guard as a second local
boundary. Other sessions can proceed.

All session saves inside an admitted turn or push are atomically conditioned on
that durable lock. Expiry rotates the owner and retains the row as a recovery
hold, so a paused process cannot write after the crash boundary. A recovery hold
cancels queued successors and rejects new frame mutations with
`SESSION_RECOVERY_REQUIRED`; it is never treated as an available queue slot.

After admission, a turn whose expected number differs from persisted `frameTurn`
returns 409 with `code: "FRAME_STALE"`. An opening turn for a session that has
already opened (persisted `frameTurn` past 0, or a last frame that already has
narration) returns 409 with `code: "FRAME_ALREADY_OPENED"`; the client should
reload rather than open again. A push whose frame ID no longer matches
the latest resolution returns 409 before spending stress or consuming RNG.
The client should refresh obsolete state before another action. It must not
automatically replay a failed mutating request.

The ledger serializes frame turns, not `/api/chat` or direct MCP mutations. The
shared native scheduler remains the sole runtime/profile inference queue; native
frame execution is still disabled. Cancellation does not claim rollback of
SQLite effects.

## Verification

`admission.test.ts` exercises the actual turn/push route functions with blocked
executor boundaries: same-session overlaps, both cross-route directions,
completed-response replay, independent sessions, failure release, module
reloads, stale revisions, initial turn zero, strict input validation, and push
recovery after partial execution or terminal lease loss.
`frame-turn-request-manager.test.ts` and `sqlite-session-concurrency.test.ts`
cover the durable cross-process boundary and atomically reject a stale owner's
write after lease expiry. `push.test.ts` runs the real deterministic push against
cloned persistence snapshots, verifies a stale frame changes neither stress nor
RNG, and pins the partial-commit boundary before the first mutation.

These tests use no model calls, credentials, network service or saved campaign.
