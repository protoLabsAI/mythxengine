/**
 * One named retry policy for provider errors on the GM turn's model calls
 * (#1291 E3). RESOLVE and NARRATE run with the AI SDK's own retries off
 * (`maxRetries: 0`) and go through {@link withProviderRetry} instead, so a
 * turn has exactly one retry layer with one set of rules. RESOLVE applies it
 * per step, at each step's model call ({@link withStepProviderRetry}), so a
 * transient failure on step 2 is retried like one on step 1; NARRATE is one
 * call and wraps it whole.
 *
 *
 * - retry only transient provider failures: HTTP 429, 500, 502, 503, 504,
 *   529 / Anthropic `overloaded_error`, and a reset network connection;
 * - never a 4xx validation or auth error, never an abort;
 * - at most {@link ProviderRetryPolicy.maxRetries} retries, backing off
 *   500ms then 1500ms with jitter, or the provider's retry-after (capped);
 * - never once anything has streamed: a half-streamed response is not
 *   replayed and a tool call is not re-run.
 *
 * An `APICallError` the provider flags `isRetryable` (408, 409, any 5xx, a
 * wrapped connection failure) is transient too: with the SDK's retries off,
 * this policy must cover at least what the SDK used to retry.
 */

import {
  APICallError,
  type LanguageModel,
  type LanguageModelMiddleware,
  wrapLanguageModel,
} from "ai";

export interface ProviderRetryPolicy {
  /** Retries after the first attempt. */
  readonly maxRetries: number;
  /** Base backoff before retry n (0-based); the last entry repeats. */
  readonly backoffMs: readonly number[];
  /** Multiplicative jitter: each delay is scaled by [1 - j, 1 + j]. */
  readonly jitterRatio: number;
  /** Upper bound on a provider-supplied retry-after. */
  readonly retryAfterCapMs: number;
}

/** The GM turn's provider retry policy (RESOLVE and NARRATE). */
export const GM_PROVIDER_RETRY: ProviderRetryPolicy = Object.freeze({
  maxRetries: 2,
  backoffMs: Object.freeze([500, 1500]),
  jitterRatio: 0.2,
  retryAfterCapMs: 5000,
});

export type ProviderErrorClass =
  | { retryable: true; reason: string; retryAfterMs?: number }
  | { retryable: false; reason: string };

const TRANSIENT_STATUS = new Set([429, 500, 502, 503, 504, 529]);

/** Provider error `type`s (Anthropic's names) that map onto a transient status. */
const TRANSIENT_ERROR_TYPES: Record<string, string> = {
  overloaded_error: "overloaded",
  rate_limit_error: "http_429",
  api_error: "http_500",
};

/** Connection-level failures where the request never got a full answer. */
const NETWORK_RESET_CODES = new Set([
  "ECONNRESET",
  "EPIPE",
  "ETIMEDOUT",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
]);

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

/** The error, its `cause` chain, and a RetryError's last error. Bounded. */
function errorChain(error: unknown): Record<string, unknown>[] {
  const chain: Record<string, unknown>[] = [];
  const queue: unknown[] = [error];
  while (queue.length > 0 && chain.length < 8) {
    const record = asRecord(queue.shift());
    if (!record || chain.includes(record)) continue;
    chain.push(record);
    if ("cause" in record) queue.push(record.cause);
    if ("lastError" in record) queue.push(record.lastError);
    if ("error" in record) queue.push(record.error);
    const data = asRecord(record.data);
    if (data && "error" in data) queue.push(data.error);
  }
  return chain;
}

function isAbort(record: Record<string, unknown>): boolean {
  return record.name === "AbortError" || record.name === "TimeoutError";
}

function headerValue(headers: unknown, name: string): string | undefined {
  const record = asRecord(headers);
  if (!record) return undefined;
  for (const [key, value] of Object.entries(record)) {
    if (key.toLowerCase() === name && typeof value === "string") return value;
  }
  return undefined;
}

/**
 * A provider's retry-after in ms, from `retry-after-ms`, or `retry-after` as
 * seconds or an HTTP date. Undefined when absent or unparseable.
 */
export function parseRetryAfterMs(headers: unknown, now: number = Date.now()): number | undefined {
  const ms = headerValue(headers, "retry-after-ms");
  if (ms !== undefined) {
    const parsed = Number.parseFloat(ms);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  const after = headerValue(headers, "retry-after");
  if (after === undefined) return undefined;
  const seconds = Number(after.trim());
  if (after.trim() !== "" && Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(after);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/** `network_<code>` from the first reset code in the chain, else `network`. */
function networkReason(chain: Record<string, unknown>[]): string {
  const code = chain.find(
    (record) => typeof record.code === "string" && NETWORK_RESET_CODES.has(record.code)
  )?.code;
  return typeof code === "string" ? `network_${code}` : "network";
}

/** Classify a model-call failure under {@link GM_PROVIDER_RETRY}'s rules. */
export function classifyProviderError(error: unknown): ProviderErrorClass {
  const chain = errorChain(error);
  if (chain.some(isAbort)) return { retryable: false, reason: "aborted" };
  for (const record of chain) {
    if (APICallError.isInstance(record) && record.isRetryable) {
      const status = record.statusCode;
      const retryAfterMs = parseRetryAfterMs(record.responseHeaders);
      return {
        retryable: true,
        reason:
          status === undefined
            ? networkReason(chain)
            : status === 529
              ? "overloaded"
              : `http_${status}`,
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    }
  }
  for (const record of chain) {
    const status =
      typeof record.statusCode === "number"
        ? record.statusCode
        : typeof record.status === "number"
          ? record.status
          : undefined;
    if (status !== undefined) {
      if (!TRANSIENT_STATUS.has(status)) return { retryable: false, reason: `http_${status}` };
      const retryAfterMs = parseRetryAfterMs(record.responseHeaders ?? record.headers);
      return {
        retryable: true,
        reason: status === 529 ? "overloaded" : `http_${status}`,
        ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
      };
    }
  }
  for (const record of chain) {
    if (typeof record.type === "string" && Object.hasOwn(TRANSIENT_ERROR_TYPES, record.type)) {
      return { retryable: true, reason: TRANSIENT_ERROR_TYPES[record.type] };
    }
    if (typeof record.code === "string" && NETWORK_RESET_CODES.has(record.code)) {
      return { retryable: true, reason: `network_${record.code}` };
    }
  }
  return { retryable: false, reason: "not_transient" };
}

/** The wait before retry `retryIndex` (0-based). */
export function retryDelayMs(
  policy: ProviderRetryPolicy,
  retryIndex: number,
  retryAfterMs: number | undefined,
  random: () => number = Math.random
): number {
  if (retryAfterMs !== undefined) return Math.min(retryAfterMs, policy.retryAfterCapMs);
  const base =
    policy.backoffMs[Math.min(retryIndex, policy.backoffMs.length - 1)] ??
    policy.backoffMs[policy.backoffMs.length - 1] ??
    0;
  const scale = 1 + policy.jitterRatio * (random() * 2 - 1);
  return Math.max(0, Math.round(base * scale));
}

/** Stream parts that frame a call but carry no model output. */
const NON_OUTPUT_PARTS = new Set([
  "start",
  "start-step",
  "finish-step",
  "finish",
  "error",
  "abort",
]);

/**
 * True for a stream part that carries model output. Framing parts (stream /
 * step start and finish, an error, an abort) leave nothing to replay, so a
 * call that saw only those is still safe to retry. The finish parts matter:
 * the SDK emits them after a mid-stream `error` part, before the loop ends.
 */
export function isOutputPart(type: string): boolean {
  return !NON_OUTPUT_PARTS.has(type);
}

export interface ProviderRetryInfo {
  /** 1-based: the retry about to run. */
  retryCount: number;
  reason: string;
  delayMs: number;
  error: unknown;
}

export interface ProviderRetryAttempt {
  /** Call on the first streamed output: a later failure is not retried. */
  markStreamed(): void;
}

export interface ProviderRetryOptions {
  policy?: ProviderRetryPolicy;
  signal?: AbortSignal;
  /** Called before each retry's wait. */
  onRetry?: (info: ProviderRetryInfo) => void;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

/** Resolves after `ms`; rejects with the signal's reason if it aborts first. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Run `attempt`, retrying a transient provider failure under `policy`. An
 * attempt that called `markStreamed()` is never retried, nor is any failure
 * once `signal` has aborted. The final failure is rethrown unchanged.
 */
export async function withProviderRetry<T>(
  attempt: (tracker: ProviderRetryAttempt) => Promise<T>,
  options: ProviderRetryOptions = {}
): Promise<T> {
  const policy = options.policy ?? GM_PROVIDER_RETRY;
  const sleep = options.sleep ?? abortableSleep;
  for (let retries = 0; ; retries += 1) {
    let streamed = false;
    try {
      return await attempt({
        markStreamed: () => {
          streamed = true;
        },
      });
    } catch (error) {
      if (streamed || options.signal?.aborted || retries >= policy.maxRetries) throw error;
      const verdict = classifyProviderError(error);
      if (!verdict.retryable) throw error;
      const delayMs = retryDelayMs(
        policy,
        retries,
        "retryAfterMs" in verdict ? verdict.retryAfterMs : undefined,
        options.random
      );
      options.onRetry?.({ retryCount: retries + 1, reason: verdict.reason, delayMs, error });
      try {
        await sleep(delayMs, options.signal);
      } catch {
        // Aborted during the wait: the turn ends on the provider error.
        throw error;
      }
    }
  }
}

type V3LanguageModel = Parameters<typeof wrapLanguageModel>[0]["model"];
type V3StreamResult = Awaited<ReturnType<V3LanguageModel["doStream"]>>;
type V3StreamPart = V3StreamResult["stream"] extends ReadableStream<infer Part> ? Part : never;

/** Provider stream parts that carry no model output (framing and metadata). */
const NON_OUTPUT_MODEL_PARTS = new Set(["stream-start", "response-metadata", "raw", "finish"]);

/** A stream that replays `head`, then pipes the rest of `reader`. */
function replayThenPipe(
  head: V3StreamPart[],
  reader: ReadableStreamDefaultReader<V3StreamPart>,
  done: boolean
): ReadableStream<V3StreamPart> {
  return new ReadableStream<V3StreamPart>({
    start(controller) {
      for (const part of head) controller.enqueue(part);
      if (done) controller.close();
    },
    async pull(controller) {
      try {
        const next = await reader.read();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * One provider call under the retry policy: the call fails when `doStream`
 * throws, or when its stream errors (an `error` part or a read failure)
 * before the first output part. Parts are held until that first output
 * part, so a failed attempt has handed the SDK nothing; from it on, the
 * stream is passed through and a later error is the SDK's, never retried.
 */
async function streamUntilFirstOutput(
  doStream: () => PromiseLike<V3StreamResult>
): Promise<V3StreamResult> {
  const result = await doStream();
  const reader = result.stream.getReader();
  const head: V3StreamPart[] = [];
  let done = false;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) {
        done = true;
        break;
      }
      const part = next.value;
      if (part.type === "error") throw part.error;
      head.push(part);
      if (!NON_OUTPUT_MODEL_PARTS.has(part.type)) break;
    }
  } catch (error) {
    reader.cancel(error).catch(() => {});
    throw error;
  }
  return { ...result, stream: replayThenPipe(head, reader, done) };
}

export interface StepProviderRetryOptions {
  policy?: ProviderRetryPolicy;
  onRetry?: (info: ProviderRetryInfo) => void;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

/** {@link GM_PROVIDER_RETRY} as model middleware: every streamed call is retried on its own. */
export function providerRetryMiddleware(
  options: StepProviderRetryOptions = {}
): LanguageModelMiddleware {
  return {
    specificationVersion: "v3",
    wrapStream: ({ doStream, params }) =>
      withProviderRetry(() => streamUntilFirstOutput(doStream), {
        ...options,
        signal: params.abortSignal,
      }),
  };
}

/**
 * `model` with each streamed call (each RESOLVE step) retried under the
 * policy. A gateway id string or a v2 model is returned unchanged: neither
 * can take v3 middleware, and the turn's models are v3 provider instances.
 */
export function withStepProviderRetry(
  model: LanguageModel,
  options: StepProviderRetryOptions = {}
): LanguageModel {
  if (typeof model === "string" || model.specificationVersion !== "v3") return model;
  return wrapLanguageModel({ model, middleware: providerRetryMiddleware(options) });
}
