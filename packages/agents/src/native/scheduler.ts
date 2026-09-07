import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";
import { z } from "zod";
import { NativeRuntimeError } from "./errors.js";
import {
  NativeScheduleRequestSchema,
  type NativeExecutionContext,
  type NativeOperationState,
  type NativeScheduledOperation,
  type NativeScheduleRequest,
  type NativeWorkerTask,
} from "./operations.js";

const LimitsSchema = z
  .object({
    maxQueuedPerProfile: z.number().int().min(0).max(128).default(8),
    maxQueuedTotal: z.number().int().min(0).max(1024).default(64),
    maxProfiles: z.number().int().min(1).max(128).default(16),
  })
  .strict();

interface Entry {
  start(): void;
  cancel(code: "aborted" | "timeout"): void;
}
interface Profile {
  active?: Entry;
  queue: Entry[];
}

/** No raw provider exception or caller-controlled abort reason crosses this seam. */
function safeFailure(error: unknown): NativeRuntimeError {
  return new NativeRuntimeError(error instanceof NativeRuntimeError ? error.code : "provider");
}

/**
 * Process-local FIFO. Use the shared instance below across all native consumers.
 * A slot belongs to an operation, never a workflow or role. Local authorization,
 * trusted profile canonicalization and cross-process ownership are not provided.
 */
export class NativeOperationScheduler {
  private readonly profiles = new Map<string, Profile>();
  private readonly scope = new AsyncLocalStorage<{ active: boolean }>();
  private readonly limits: z.output<typeof LimitsSchema>;
  private queued = 0;

  constructor(limits: z.input<typeof LimitsSchema> = {}) {
    const parsed = LimitsSchema.safeParse(limits);
    if (!parsed.success) throw new NativeRuntimeError("configuration");
    this.limits = parsed.data;
  }

  schedule<T>(
    request: NativeScheduleRequest,
    worker: (context: NativeExecutionContext) => NativeWorkerTask<T>
  ): NativeScheduledOperation<T> {
    // Reject even cross-profile nesting: A→B and B→A would otherwise deadlock.
    if (this.scope.getStore()?.active) throw new NativeRuntimeError("configuration");
    const { signal, ...configuration } = request;
    const parsed = NativeScheduleRequestSchema.safeParse(configuration);
    if (!parsed.success || (signal !== undefined && !(signal instanceof AbortSignal))) {
      throw new NativeRuntimeError("configuration");
    }
    const { key, budget } = parsed.data;
    const profileKey = JSON.stringify([key.provider, key.runtimeId, key.profileId]);
    const existing = this.profiles.get(profileKey);
    if (
      (!existing && this.profiles.size >= this.limits.maxProfiles) ||
      (existing?.active &&
        (existing.queue.length >= this.limits.maxQueuedPerProfile ||
          this.queued >= this.limits.maxQueuedTotal))
    ) {
      // Admission refused, not quota exhaustion and not a retry recommendation.
      throw new NativeRuntimeError("configuration");
    }

    const profile = existing ?? { queue: [] };
    this.profiles.set(profileKey, profile);
    const controller = new AbortController();
    const ownership = { active: false };
    let state: NativeOperationState = "queued";
    let cancellation: NativeRuntimeError | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let queueDeadline: number | undefined;
    let resolveResult!: (value: T) => void;
    let rejectResult!: (reason: NativeRuntimeError) => void;
    let resolveSettled!: () => void;
    const result = new Promise<T>((resolve, reject) => {
      resolveResult = resolve;
      rejectResult = reject;
    });
    const settled = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    // Cancellation can precede the caller attaching a handler. This observes,
    // but does not change, the public promise's rejection.
    void result.catch(() => {});

    const finish = () => {
      if (state === "settled") return;
      state = "settled";
      ownership.active = false;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (profile.active === entry) profile.active = undefined;
      resolveSettled();
      if (!profile.active) {
        const next = profile.queue.shift();
        if (next) {
          this.queued--;
          profile.active = next;
          next.start();
        } else {
          this.profiles.delete(profileKey);
        }
      }
    };
    const cancel = (code: "aborted" | "timeout") => {
      if (state === "settled" || cancellation) return;
      cancellation = new NativeRuntimeError(code);
      rejectResult(cancellation);
      if (state === "queued") {
        const index = profile.queue.indexOf(entry);
        if (index !== -1) {
          profile.queue.splice(index, 1);
          this.queued--;
        }
        finish();
      } else {
        state = "cancelling";
        // Never free the permit here: interrupt acknowledgment/result rejection
        // is not evidence that child streams and tool callbacks have stopped.
        controller.abort(cancellation);
      }
    };
    const abort = () => cancel("aborted");
    const entry: Entry = {
      cancel,
      start: () => {
        if (signal?.aborted) {
          cancel("aborted");
          return;
        }
        if (queueDeadline !== undefined && performance.now() >= queueDeadline) {
          cancel("timeout");
          return;
        }
        state = "active";
        ownership.active = true;
        clearTimeout(timer);
        const deadline = performance.now() + budget.executionTimeoutMs;
        timer = setTimeout(() => cancel("timeout"), budget.executionTimeoutMs);
        let task: NativeWorkerTask<T>;
        try {
          task = this.scope.run(ownership, () =>
            worker({
              signal: controller.signal,
              budget: Object.freeze({ ...budget }),
              deadline,
            })
          );
        } catch (error) {
          rejectResult(safeFailure(error));
          finish();
          return;
        }
        // Attach handlers to both promises immediately; result can fail early
        // while cleanup is still in progress. Success is published only after
        // both promises settle, so a cleanup failure cannot look successful.
        const outcome = task.result.then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => {
            const failure = safeFailure(error);
            rejectResult(failure);
            return { ok: false as const, failure };
          }
        );
        const cleanup = task.settled.then(
          () => undefined,
          (error: unknown) => safeFailure(error)
        );
        void Promise.all([outcome, cleanup]).then(([value, cleanupFailure]) => {
          if (performance.now() >= deadline) cancel("timeout");
          if (!cancellation) {
            if (cleanupFailure) rejectResult(cleanupFailure);
            else if (value.ok) resolveResult(value.value);
          }
          finish();
        });
      },
    };

    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) {
      cancel("aborted");
    } else if (profile.active) {
      profile.queue.push(entry);
      this.queued++;
      queueDeadline = performance.now() + budget.queueTimeoutMs;
      timer = setTimeout(() => cancel("timeout"), budget.queueTimeoutMs);
    } else {
      profile.active = entry;
      entry.start();
    }
    return {
      result,
      settled,
      cancel: abort,
      get state() {
        return state;
      },
    };
  }
}

/** Verification, GM, both player paths and worldgen must share this host instance. */
export const nativeOperationScheduler = new NativeOperationScheduler();
