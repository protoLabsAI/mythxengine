# Frame request ledger

Every frame turn has a client-generated UUID that stays fixed for that one HTTP
submission. The server binds it to the session, expected frame turn, and a
canonical SHA-256 digest of the intent. Reusing the UUID with different input is
a conflict. Retrying an already completed UUID returns its stored `GameFrame`
without invoking the model, tools, or memory scheduler again.

## Admission and queue

`frame_turn_requests` is the durable operation record. `frame_session_locks`
allows one frame mutation per session across processes, including deterministic
pushes. Other turn requests wait in creation order, with at most eight queued
requests per session. The route
publishes `FRAME_TURN_QUEUED { requestId, position }` when the position changes;
the initiating frame client displays it and ignores another tab's request ID.

An active host heartbeats its request and lock. A claim with no heartbeat for
two minutes is moved to `recovery_required`; its lock becomes a durable recovery
hold rather than being freed. Ownership is rotated at that boundary, and every
session write includes the current operation ID and owner in the same SQLite
`UPDATE` predicate. A paused host therefore cannot resume a state write after
expiry. Already queued turns are cancelled, and new turns or pushes receive
`SESSION_RECOVERY_REQUIRED` until the explicit inspection/resolution flow clears
the hold. The two-minute lease is a crash detector, not an execution timeout:
healthy long model calls retain the claim by heartbeat.

Pushes use the same fenced lock with `operation_type = 'push'` and their own
heartbeat. The fence spans both the stress/RNG save and the upgraded-frame save.
An error after push execution starts, or loss of ownership at terminal release,
converts the lock to a recovery hold. This prevents a second push from spending
stress or advancing RNG while the first outcome is uncertain.

The existing shared native scheduler from #673 remains the single bounded queue
for inference by runtime/profile. This request queue serializes mutations by
game session and does not add a provider, role, or native queue. Native frame
activation remains disabled.

## Tool operations and recovery

`frame_turn_tool_calls` binds the provider's tool-call ID to its request, tool
name, input digest, status, and serialized result. The host writes `started`
before entering guarded dispatch and `completed` plus the result after it
returns. A duplicate completed call reuses the result. A call observed as
`started` or `uncertain` is never dispatched again, because its SQLite mutation
may already have committed.

The browser disconnect signal flows through the route, `HostGMTurnPort`, the AI
SDK call, and `ToolContext.abortSignal`. Cancellation before admission marks a
request `cancelled` with no possible effects. Once execution begins, an abort,
provider failure, lost host, or uncertain tool moves the request to
`recovery_required`. Cancellation is not rollback. The response tells the
player to review current state; the recovery hold blocks further frame mutation
until the state is explicitly resolved. The server never auto-replays a
mutating turn.

## Verification

The storage suite covers immutable identity, completed-response replay, FIFO
session locking, queue bounds, independent sessions, expired-host recovery,
cross-connection stale-writer fencing, queued-successor quarantine, push
heartbeat and partial-commit recovery,
completed tool deduplication, uncertain-tool quarantine, and cancellation before
execution. Route tests pin replay without a second executor/memory call. The API
SDK golden and executor integration tests pin signal and durable-dispatch
propagation while preserving prompt, history, narration, EventBus/training, and
`GameFrame` projection behavior.
