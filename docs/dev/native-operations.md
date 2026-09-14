# Native operation port and scheduler

Internal foundation only: `packages/agents/src/native/operations.ts` defines the
text, schema-validated structured output, and guarded tool-turn port.
`scheduler.ts` serializes native inference by trusted runtime/profile identity.
Neither module has a public package export or starts a provider. Existing API
models and application resolvers are unchanged; native activation remains off.

## Ownership and admission

All native inference consumers must share the process-local
`nativeOperationScheduler`: verification, GM turns, both player paths, and each
canonical LangGraph model invocation. Passive discovery does not use this
inference port and must not trigger a model call.

The host registry supplies `{ provider, runtimeId, profileId }`. These opaque
identifiers are validated, but their authority is **not** established by Zod.
The registry must canonicalize aliases for the same underlying executable and
auth/profile store to the same key; browser/model-supplied IDs or duplicate
registry entries must never be used to evade serialization. Model choice and
role are intentionally excluded from the key. Separate profiles can run in
parallel. This is not a distributed lock: multiple host processes must not own
the same native profile without a separate cross-process coordinator.

Defaults are one active operation per key, eight queued per key, 64 queued
overall, and 16 simultaneously occupied keys. Each admission limit is bounded
and configurable by the host. FIFO arrival order applies across roles; cancelled
or expired waiters are removed immediately. Empty profile entries are removed.
Invalid configuration, nested acquisition and full admission limits currently
use the safe `configuration` error code, **not** provider quota or a suggestion
to automatically retry. There is no queue UI or public error copy in this slice.

## Result is not cleanup

`schedule(request, worker)` returns `{ result, settled, cancel, state }`. The
worker factory returns `{ result, settled }` **synchronously**. Async provider
startup belongs inside those promises. A factory may throw only before owning
runtime resources; once resources exist it must return the cleanup handle even
if startup fails. Port implementations are trusted host code, not deserialized
functions or arbitrary async factories.

The worker's `settled` promise may settle only once all owned child processes,
streams, tool callbacks and transport work are quiescent. It may reject to report
cleanup failure, but rejection must still mean that no owned work remains live.
Interrupt acknowledgment or a rejected model-result promise does not satisfy
this contract. The scheduler observes both promises immediately and holds the
permit until **both** settle. Success is published only then; worker/cleanup
errors are mapped to fresh `NativeRuntimeError` instances without raw messages.

Queued cancellation never invokes the worker. Active cancellation promptly
rejects the public result and aborts the worker's signal, but the state remains
`cancelling` and the permit remains occupied until actual worker settlement.
Repeated cancellation is harmless; caller-supplied abort reasons are not exposed.
If a broken worker ignores cancellation or never settles, the profile remains
occupied fail-closed. Its waiters still expire; the scheduler never pretends that
a timeout proves cleanup. Real provider adapters must implement bounded cleanup
and must not resolve their cleanup handle while native work can still execute.

Cancellation is not SQLite rollback. Frame session locking and mutating-call
deduplication are supplied by the
[frame request ledger](./frame-request-ledger.md) around the consumer.

## Deadlines, budgets, and workflow ownership

Queue and execution deadlines each default to 60 seconds and are independently
capped at ten minutes. Queue timing starts on enqueue, execution timing on
worker start. The worker receives an immutable budget and a monotonic
`performance.now()` execution deadline. Timers propagate cancellation; elapsed
deadline checks also guard dispatch/completion when timer callbacks are delayed.
Timers and external abort listeners are removed on settlement.

Input/output/tool budgets travel through the shared port: defaults are 1 MiB
input, 4 MiB output and 12 tool calls; hard configuration caps are 1 MiB, 16 MiB
and 128 calls. Enforcement of byte accounting, validated structured output,
allowlisted tools and tool-call counting belongs to provider adapters. The
scheduler enforces admission and deadlines, not stream content or game logic.
Text-only/structured consumers should request zero tools and require the
verified tool-free capability profile; these numbers are not an isolation proof.

A world-generation workflow **does not acquire a workflow-wide permit**. Each
model invocation acquires once; after settlement the next graph node may acquire
again. Inside a worker, do not call `schedule` recursively or schedule a second
profile while holding the first. AsyncLocalStorage rejects these nested
acquisitions before queuing, including after `await`, to avoid self-deadlock and
cross-profile lock cycles. Stale async descendants may acquire after their former
ownership has fully settled. Host tool callbacks must not start nested inference
while a native turn owns its permit; any such workflow needs explicit staging.

## Remaining wiring and verification

The remaining consumer integration gates are #666 (native GM transport), #667
(players), #669 (canonical worldgen), and #662 (explicit verification/onboarding).
Provider isolation, local request authorization, managed login and safe public
error presentation remain separate. This internal port does not masquerade as
an AI SDK `LanguageModel` or add a second provider tool loop.

Tests use deferred worker/result/cleanup fakes and no real account calls:

```bash
pnpm --filter @mythxengine/agents test src/native/__tests__/scheduler.test.ts
pnpm exec tsx packages/agents/src/native/__tests__/scheduler-smoke.ts
bun packages/agents/src/native/__tests__/scheduler-smoke.ts
```

The direct smoke covers Node 22 and Bun without attempting to run Vitest under
Bun. The tests cover cross-role FIFO, queue bounds, deadlines, cancellation
races, cleanup ownership, independent profiles and nested/stale async ownership.
