import { afterEach, describe, expect, it, vi } from "vitest";
import { performance } from "node:perf_hooks";
import { NativeRuntimeError } from "../errors.js";
import { NativeOperationScheduler } from "../scheduler.js";
import {
  NativeOperationBudgetSchema,
  NativeRuntimeProfileSchema,
  type NativeExecutionContext,
  type NativeScheduleRequest,
} from "../operations.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function controlled() {
  const result = deferred<string>();
  const cleanup = deferred<void>();
  const worker = vi.fn((_context: NativeExecutionContext) => ({
    result: result.promise,
    settled: cleanup.promise,
  }));
  return { result, cleanup, worker };
}
const request: NativeScheduleRequest = {
  key: { provider: "claude-cli", runtimeId: "installed", profileId: "default" },
  role: "gm",
  operation: "tools",
};
const immediate = () => ({ result: Promise.resolve("done"), settled: Promise.resolve() });
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("native runtime-profile scheduler", () => {
  it("shares one FIFO across verification, GM, both players and worldgen", async () => {
    const scheduler = new NativeOperationScheduler();
    const roles = ["verification", "gm", "player", "companion", "world-generation"] as const;
    const work = roles.map(() => controlled());
    const handles = roles.map((role, i) =>
      scheduler.schedule({ ...request, role }, work[i]!.worker)
    );
    expect(handles.map((handle) => handle.state)).toEqual([
      "active",
      "queued",
      "queued",
      "queued",
      "queued",
    ]);
    for (let i = 0; i < roles.length; i++) {
      expect(work[i]!.worker).toHaveBeenCalledOnce();
      expect(work.slice(i + 1).every((item) => item.worker.mock.calls.length === 0)).toBe(true);
      work[i]!.result.resolve(roles[i]!);
      work[i]!.cleanup.resolve();
      await expect(handles[i]!.result).resolves.toBe(roles[i]);
      await handles[i]!.settled;
    }
    expect(handles.every((handle) => handle.state === "settled")).toBe(true);
  });

  it("does not publish success or release the permit before cleanup", async () => {
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const handle = scheduler.schedule(request, first.worker);
    const next = vi.fn(immediate);
    const queued = scheduler.schedule(request, next);
    const complete = vi.fn();
    void handle.result.then(complete);
    first.result.resolve("done");
    await tick();
    expect(complete).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
    expect(handle.state).toBe("active");
    first.cleanup.resolve();
    await handle.settled;
    await queued.settled;
    expect(complete).toHaveBeenCalledWith("done");
  });

  it("rejects active cancellation promptly but retains the permit through actual cleanup", async () => {
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const handle = scheduler.schedule(request, first.worker);
    const next = vi.fn(immediate);
    const queued = scheduler.schedule({ ...request, role: "player" }, next);
    handle.cancel();
    handle.cancel();
    await expect(handle.result).rejects.toMatchObject({ code: "aborted" });
    expect(first.worker.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(handle.state).toBe("cancelling");
    // Real runtimes may reject their result at interrupt acknowledgment,
    // long before streams, child processes or host tool callbacks quiesce.
    first.result.reject(new Error("early interrupt"));
    await tick();
    expect(next).not.toHaveBeenCalled();
    first.cleanup.resolve();
    await handle.settled;
    await queued.settled;
    expect(next).toHaveBeenCalledOnce();
  });

  it("waits for the result too if cleanup settles first", async () => {
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const handle = scheduler.schedule(request, first.worker);
    const next = vi.fn(immediate);
    const queued = scheduler.schedule(request, next);
    first.cleanup.resolve();
    await tick();
    expect(next).not.toHaveBeenCalled();
    first.result.resolve("done");
    await handle.settled;
    await queued.settled;
  });

  it("removes cancelled queued entries without starving the next waiter", async () => {
    const scheduler = new NativeOperationScheduler({ maxQueuedPerProfile: 1 });
    const first = controlled();
    const active = scheduler.schedule(request, first.worker);
    const cancelledWorker = vi.fn(immediate);
    const queued = scheduler.schedule(request, cancelledWorker);
    queued.cancel();
    await expect(queued.result).rejects.toMatchObject({ code: "aborted" });
    await queued.settled;
    expect(queued.state).toBe("settled");
    const last = scheduler.schedule(request, immediate);
    first.result.resolve("done");
    first.cleanup.resolve();
    await active.settled;
    await last.settled;
    expect(cancelledWorker).not.toHaveBeenCalled();
  });

  it("handles pre-aborted input without starting a worker or leaking profile capacity", async () => {
    const scheduler = new NativeOperationScheduler({ maxProfiles: 1 });
    const signal = AbortSignal.abort("FAKE_SECRET");
    const worker = vi.fn(immediate);
    const handle = scheduler.schedule({ ...request, signal }, worker);
    await expect(handle.result).rejects.toMatchObject({
      code: "aborted",
      message: "Native runtime failed: aborted",
    });
    await handle.settled;
    expect(worker).not.toHaveBeenCalled();
    await scheduler.schedule({ ...request, key: { ...request.key, profileId: "other" } }, immediate)
      .settled;
  });

  it("propagates external abort without leaking the supplied reason", async () => {
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const external = new AbortController();
    const handle = scheduler.schedule({ ...request, signal: external.signal }, first.worker);
    external.abort("FAKE_SECRET");
    await expect(handle.result).rejects.toMatchObject({
      message: "Native runtime failed: aborted",
    });
    expect(first.worker.mock.calls[0]![0].signal.reason).toMatchObject({ code: "aborted" });
    first.result.resolve("too late");
    first.cleanup.resolve();
    await handle.settled;
    handle.cancel();
    expect(handle.state).toBe("settled");
  });

  it("bounds per-profile and total queue admission without interfering with active work", async () => {
    const scheduler = new NativeOperationScheduler({ maxQueuedPerProfile: 1, maxQueuedTotal: 1 });
    const first = controlled();
    const active = scheduler.schedule(request, first.worker);
    const queued = scheduler.schedule(request, immediate);
    expect(() => scheduler.schedule(request, immediate)).toThrow(
      "Native runtime failed: configuration"
    );
    const otherRequest = { ...request, key: { ...request.key, profileId: "other" } };
    const other = controlled();
    const otherActive = scheduler.schedule(otherRequest, other.worker);
    expect(() => scheduler.schedule(otherRequest, immediate)).toThrow(
      "Native runtime failed: configuration"
    );
    queued.cancel();
    const otherQueued = scheduler.schedule(otherRequest, immediate);
    first.result.resolve("first");
    first.cleanup.resolve();
    other.result.resolve("other");
    other.cleanup.resolve();
    await Promise.all([active.settled, queued.settled, otherActive.settled, otherQueued.settled]);
  });

  it("bounds active profile count and frees entries after success", async () => {
    const scheduler = new NativeOperationScheduler({ maxProfiles: 1, maxQueuedPerProfile: 0 });
    const first = controlled();
    const active = scheduler.schedule(request, first.worker);
    const otherRequest = { ...request, key: { ...request.key, profileId: "other" } };
    expect(() => scheduler.schedule(otherRequest, immediate)).toThrow(NativeRuntimeError);
    expect(() => scheduler.schedule(request, immediate)).toThrow(NativeRuntimeError);
    first.result.resolve("done");
    first.cleanup.resolve();
    await active.settled;
    await scheduler.schedule(otherRequest, immediate).settled;
  });

  it.each(["provider", "runtimeId", "profileId"] as const)(
    "runs distinct %s keys independently",
    async (field) => {
      const scheduler = new NativeOperationScheduler();
      const first = controlled();
      const active = scheduler.schedule(request, first.worker);
      const key = { ...request.key, [field]: field === "provider" ? ("codex" as const) : "other" };
      const independent = scheduler.schedule({ ...request, key }, immediate);
      await expect(independent.result).resolves.toBe("done");
      expect(active.state).toBe("active");
      first.result.resolve("done");
      first.cleanup.resolve();
      await active.settled;
    }
  );

  it.each([false, true])(
    "releases failure only after cleanup (cleanup failure=%s)",
    async (cleanupFailure) => {
      const scheduler = new NativeOperationScheduler();
      const first = controlled();
      const active = scheduler.schedule(request, first.worker);
      const next = vi.fn(immediate);
      const queued = scheduler.schedule(request, next);
      if (cleanupFailure) first.result.resolve("not a success");
      else first.result.reject(new Error("FAKE_SECRET"));
      await tick();
      expect(next).not.toHaveBeenCalled();
      if (cleanupFailure) first.cleanup.reject(new Error("FAKE_SECRET"));
      else first.cleanup.resolve();
      await expect(active.result).rejects.toMatchObject({
        code: "provider",
        message: "Native runtime failed: provider",
      });
      await active.settled;
      await queued.settled;
    }
  );

  it("releases synchronous startup failure and preserves only safe error codes", async () => {
    const scheduler = new NativeOperationScheduler();
    const error = new NativeRuntimeError("protocol");
    error.message = "FAKE_SECRET";
    const failed = scheduler.schedule(request, () => {
      throw error;
    });
    await expect(failed.result).rejects.toMatchObject({
      code: "protocol",
      message: "Native runtime failed: protocol",
    });
    await failed.settled;
    await scheduler.schedule(request, immediate).settled;
  });

  it("expires a queued deadline without starting inference", async () => {
    vi.useFakeTimers();
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const active = scheduler.schedule(request, first.worker);
    const next = vi.fn(immediate);
    const queued = scheduler.schedule({ ...request, budget: { queueTimeoutMs: 10 } }, next);
    await vi.advanceTimersByTimeAsync(10);
    await expect(queued.result).rejects.toMatchObject({ code: "timeout" });
    expect(next).not.toHaveBeenCalled();
    first.result.resolve("done");
    first.cleanup.resolve();
    await active.settled;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("lets queued waiters expire and other profiles proceed while an aborted worker stays unclean", async () => {
    vi.useFakeTimers();
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const active = scheduler.schedule(request, first.worker);
    const next = vi.fn(immediate);
    const queued = scheduler.schedule({ ...request, budget: { queueTimeoutMs: 10 } }, next);
    active.cancel();
    await expect(active.result).rejects.toMatchObject({ code: "aborted" });
    await vi.advanceTimersByTimeAsync(10);
    await expect(queued.result).rejects.toMatchObject({ code: "timeout" });
    await queued.settled;
    expect(next).not.toHaveBeenCalled();
    expect(active.state).toBe("cancelling");
    const independent = scheduler.schedule(
      { ...request, key: { ...request.key, profileId: "independent" } },
      immediate
    );
    await expect(independent.result).resolves.toBe("done");
    await independent.settled;
    expect(active.state).toBe("cancelling");
    // Both worker promises remained pending through queue expiry and independent
    // completion. Release the fixture explicitly so the test leaves no timers.
    first.result.reject(new NativeRuntimeError("aborted"));
    first.cleanup.resolve();
    await active.settled;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("times out active work but never force-releases an unclean worker", async () => {
    vi.useFakeTimers();
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const active = scheduler.schedule(
      { ...request, budget: { executionTimeoutMs: 10 } },
      first.worker
    );
    const next = vi.fn(immediate);
    const queued = scheduler.schedule(request, next);
    await vi.advanceTimersByTimeAsync(10);
    await expect(active.result).rejects.toMatchObject({ code: "timeout" });
    expect(active.state).toBe("cancelling");
    expect(next).not.toHaveBeenCalled();
    first.result.reject(new NativeRuntimeError("aborted"));
    await vi.advanceTimersByTimeAsync(1000);
    expect(next).not.toHaveBeenCalled();
    first.cleanup.resolve();
    await active.settled;
    await queued.settled;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("checks elapsed queue/execution deadlines even before timer callbacks run", async () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(0);
    const scheduler = new NativeOperationScheduler();
    const first = controlled();
    const active = scheduler.schedule(
      { ...request, budget: { executionTimeoutMs: 10 } },
      first.worker
    );
    const next = vi.fn(immediate);
    const queued = scheduler.schedule({ ...request, budget: { queueTimeoutMs: 10 } }, next);
    now.mockReturnValue(11);
    first.result.resolve("late");
    first.cleanup.resolve();
    await expect(active.result).rejects.toMatchObject({ code: "timeout" });
    await expect(queued.result).rejects.toMatchObject({ code: "timeout" });
    await active.settled;
    await queued.settled;
    expect(next).not.toHaveBeenCalled();
  });

  it("passes immutable budgets and a monotonic deadline to the worker", async () => {
    const scheduler = new NativeOperationScheduler();
    const before = performance.now();
    const worker = vi.fn((ctx: NativeExecutionContext) => {
      expect(ctx.budget.maxInputBytes).toBe(1_048_576);
      expect(ctx.budget.maxOutputBytes).toBe(1024);
      expect(ctx.budget.maxToolCalls).toBe(0);
      expect(Object.isFrozen(ctx.budget)).toBe(true);
      expect(ctx.deadline).toBeGreaterThanOrEqual(before + 100);
      return immediate();
    });
    await scheduler.schedule(
      { ...request, budget: { executionTimeoutMs: 100, maxOutputBytes: 1024, maxToolCalls: 0 } },
      worker
    ).settled;
    expect(worker).toHaveBeenCalledOnce();
  });

  it("rejects nested same/cross-profile acquisition after awaits instead of deadlocking", async () => {
    const scheduler = new NativeOperationScheduler();
    const handle = scheduler.schedule(request, () => {
      const result = (async () => {
        await Promise.resolve();
        expect(() => scheduler.schedule(request, immediate)).toThrow(
          "Native runtime failed: configuration"
        );
        expect(() =>
          scheduler.schedule({ ...request, key: { ...request.key, profileId: "other" } }, immediate)
        ).toThrow("Native runtime failed: configuration");
        return "done";
      })();
      return { result, settled: result.then(() => {}) };
    });
    await expect(handle.result).resolves.toBe("done");
    // A worldgen workflow is outside the operation scope and acquires per node.
    for (let node = 0; node < 3; node++)
      await scheduler.schedule({ ...request, role: "world-generation" }, immediate).settled;
  });

  it("detaches external abort listeners after settlement", async () => {
    const scheduler = new NativeOperationScheduler();
    const external = new AbortController();
    const remove = vi.spyOn(external.signal, "removeEventListener");
    const handle = scheduler.schedule({ ...request, signal: external.signal }, immediate);
    await handle.settled;
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
    external.abort();
    await expect(handle.result).resolves.toBe("done");
  });

  it("allows a stale async descendant after its former ownership has fully settled", async () => {
    const scheduler = new NativeOperationScheduler();
    const trigger = deferred<void>();
    let descendant: Promise<string> | undefined;
    const first = scheduler.schedule(request, () => {
      // This continuation inherits AsyncLocalStorage, but holds no live runtime
      // resource. Once the operation releases ownership it may acquire anew.
      descendant = trigger.promise.then(async () => scheduler.schedule(request, immediate).result);
      return immediate();
    });
    await first.settled;
    trigger.resolve();
    await expect(descendant).resolves.toBe("done");
  });
});

describe("operation boundary validation", () => {
  it.each([0, -1, Infinity, NaN, 600001, 1.5])("rejects invalid deadline %s", (value) => {
    expect(NativeOperationBudgetSchema.safeParse({ executionTimeoutMs: value }).success).toBe(
      false
    );
  });
  it("rejects paths, unknown fields and invalid budgets with safe errors", () => {
    expect(
      NativeRuntimeProfileSchema.safeParse({ ...request.key, profileId: "/tmp/profile" }).success
    ).toBe(false);
    expect(NativeOperationBudgetSchema.safeParse({ token: "FAKE_SECRET" }).success).toBe(false);
    expect(() => new NativeOperationScheduler({ maxProfiles: 0 })).toThrow(
      "Native runtime failed: configuration"
    );
    expect(() =>
      new NativeOperationScheduler().schedule(
        { ...request, budget: { maxToolCalls: 129 } },
        immediate
      )
    ).toThrow("Native runtime failed: configuration");
  });
});
