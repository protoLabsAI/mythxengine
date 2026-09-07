// Direct Node22/tsx or Bun execution; no Vitest, provider process or auth access.
import assert from "node:assert/strict";
import { NativeOperationScheduler } from "../scheduler.js";
import type { NativeScheduleRequest } from "../operations.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const request: NativeScheduleRequest = {
  key: { provider: "codex", runtimeId: "fixture", profileId: "default" },
  role: "gm",
  operation: "text",
};
const immediate = () => ({ result: Promise.resolve("done"), settled: Promise.resolve() });
const scheduler = new NativeOperationScheduler({ maxQueuedPerProfile: 1 });
const result = deferred<string>();
const cleanup = deferred<void>();
const active = scheduler.schedule(request, ({ signal }) => {
  signal.addEventListener("abort", () => result.reject(signal.reason), { once: true });
  return { result: result.promise, settled: cleanup.promise };
});
let nextStarted = false;
const queued = scheduler.schedule({ ...request, role: "world-generation" }, () => {
  nextStarted = true;
  return immediate();
});
assert.throws(() => scheduler.schedule(request, immediate), { code: "configuration" });
active.cancel();
await assert.rejects(active.result, { code: "aborted" });
assert.equal(active.state, "cancelling");
assert.equal(nextStarted, false);
await scheduler.schedule(
  { ...request, key: { ...request.key, profileId: "independent" } },
  immediate
).settled;
assert.equal(nextStarted, false);
cleanup.resolve();
await active.settled;
await queued.settled;
assert.equal(nextStarted, true);

const timedResult = deferred<string>();
const timedCleanup = deferred<void>();
const timed = scheduler.schedule(
  { ...request, budget: { executionTimeoutMs: 20 } },
  ({ signal }) => {
    signal.addEventListener("abort", () => timedResult.reject(signal.reason), { once: true });
    return { result: timedResult.promise, settled: timedCleanup.promise };
  }
);
await assert.rejects(timed.result, { code: "timeout" });
assert.equal(timed.state, "cancelling");
timedCleanup.resolve();
await timed.settled;

const nested = scheduler.schedule(request, () => {
  const result = (async () => {
    await Promise.resolve();
    assert.throws(() => scheduler.schedule(request, immediate), { code: "configuration" });
    return "done";
  })();
  return { result, settled: result.then(() => {}) };
});
await nested.settled;
await assert.doesNotReject(nested.result);
console.log(
  "Native scheduler smoke passed: shared FIFO, overflow, abort/cleanup ownership, independent profile, deadline and nested acquisition"
);
