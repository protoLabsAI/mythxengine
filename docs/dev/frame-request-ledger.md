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

## Browser recovery

The frame page keeps the submitted request ID and controlled action draft in
per-tab `sessionStorage`. A reload in the same tab can inspect the original
operation without posting it again; another tab cannot overwrite that identity.
`GET /api/sessions/:sessionId/frame/turn/:requestId` expires abandoned work and
calculates its queue position in one SQLite transaction, then returns a
non-cacheable projection: committed, in progress, failed without effects, or
unknown, or reconciled by explicit review. The projection omits the owner token,
input digest, and stored error text. It includes a completed frame only after
`GameFrameSchema` validates it and its session identity matches the route.

Committed and unknown outcomes trigger an authoritative reconciliation. The
client settles the history read before starting the live-frame read, so the
displayed frame is a provably later snapshot. A reconnect or another tab's
`FRAME_TURN_FINISHED` follows the same path. Streaming started, delta, and
finished events all carry the durable request ID; prose from a different tab is
never attached to the local pending action.

Every failed, cancelled, or unknown request ends the chat log on one plain
line, "The GM lost the thread. Try again" — there is no recovery banner.
Unknown requests block frame mutations until the player clicks Try again; the
prior action is never submitted automatically. Try again re-reads the current
state, settles the request's outcome, clears any session hold (below), then
re-sends the failed turn with its draft restored — or `{ opening: true }` for
the opening turn — but only while the re-read state is still at the request's
`expectedTurn`; a moved turn means it may have committed, so nothing is
re-sent. When the re-read itself fails, the same line names why in plain
words; a game that is gone or another player's (401/404) links home instead of
offering Try again. Provider failures are logged server-side and projected as
fixed safe categories and copy.

`GET /api/sessions/:sessionId/frame/recovery` safely exposes whether the session
has a hold, its opaque operation ID, operation type, and whether effects may
have committed. It omits stored error text and ownership data. A hold is
cleared only by the player's Try again, after the current frame has been
re-read; it is one click that clears the hold, then re-sends. `GET /frame`
brackets projection with the session revision and returns an opaque review
token only for a stable snapshot. The client posts that token with the reviewed
frame ID/turn and recovery ID. One SQLite transaction verifies the session
revision, hold, and persisted frame, terminalizes a held turn as reconciled,
then deletes only that hold. A failed opening turn has no committed frame to
name, so its review posts `frameId: null` with `turn: 0` (its projected
`frame-0` ID is intentionally ephemeral). That shape is accepted only while the
session has no committed frame — no `lastFrame`, an empty `frameHistory`, and
frame turn zero — otherwise it answers 409 `FRAME_CHANGED`. Another tab observes the terminal reconciled request,
refreshes authoritative state, and stops polling without replay. Reconnect and
status polling inspect recovery but never clear it.

The deterministic push endpoint shares the session mutation lock and creates a
durable session hold when execution becomes uncertain. It does not yet have a
per-push status record that can prove a completed individual push. After a
dropped push response, the client refreshes frame/history and inspects the
session hold; it does not claim turn-ledger completion guarantees or offer
automatic replay.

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
