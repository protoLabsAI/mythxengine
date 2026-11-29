/** GM_PROVIDER_RETRY (#1291 E3): the policy, and its use on RESOLVE and NARRATE. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { APICallError } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../../lib/guarded-tool-dispatch";
import { createApiSdkGMTurnPort } from "../api-sdk-turn";
import {
  GM_PROVIDER_RETRY,
  classifyProviderError,
  isOutputPart,
  parseRetryAfterMs,
  retryDelayMs,
  withProviderRetry,
  type ProviderRetryPolicy,
} from "../retry-policy";

const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

beforeEach(() => {
  spanExporter.reset();
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  };
});

function apiError(statusCode: number, responseHeaders?: Record<string, string>): APICallError {
  return new APICallError({
    message: `Synthetic HTTP ${statusCode}`,
    url: "https://provider.test/v1/messages",
    requestBodyValues: {},
    statusCode,
    responseHeaders,
  });
}

/** A sleep that records each wait and returns at once. */
function recordingSleep() {
  const waits: number[] = [];
  return {
    waits,
    sleep: async (ms: number) => {
      waits.push(ms);
    },
  };
}

describe("GM_PROVIDER_RETRY", () => {
  it("is two retries, 500ms then 1500ms, retry-after capped at 5s", () => {
    expect(GM_PROVIDER_RETRY.maxRetries).toBe(2);
    expect(GM_PROVIDER_RETRY.backoffMs).toEqual([500, 1500]);
    expect(GM_PROVIDER_RETRY.retryAfterCapMs).toBe(5000);
  });

  it("classifies transient statuses, overload and network resets as retryable", () => {
    for (const status of [429, 500, 502, 503, 504]) {
      expect(classifyProviderError(apiError(status))).toMatchObject({
        retryable: true,
        reason: `http_${status}`,
      });
    }
    expect(classifyProviderError(apiError(529))).toMatchObject({
      retryable: true,
      reason: "overloaded",
    });
    // Anthropic's mid-stream error part carries only the error type.
    expect(
      classifyProviderError({ type: "overloaded_error", message: "Overloaded" })
    ).toMatchObject({ retryable: true, reason: "overloaded" });
    const reset = new TypeError("fetch failed", {
      cause: Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }),
    });
    expect(classifyProviderError(reset)).toMatchObject({
      retryable: true,
      reason: "network_ECONNRESET",
    });
  });

  it("ignores error types that are only inherited Object.prototype keys", () => {
    for (const type of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      expect(classifyProviderError({ type, message: "x" })).toEqual({
        retryable: false,
        reason: "not_transient",
      });
    }
  });

  it("never retries validation or auth errors, aborts, or unknown failures", () => {
    for (const status of [400, 401, 403, 404, 422]) {
      expect(classifyProviderError(apiError(status)).retryable).toBe(false);
    }
    expect(classifyProviderError(new DOMException("aborted", "AbortError")).retryable).toBe(false);
    expect(classifyProviderError(new Error("Synthetic failure")).retryable).toBe(false);
    expect(classifyProviderError({ code: "rate_limit", retryAfter: 5 }).retryable).toBe(false);
  });

  it("counts only output parts as streamed, not the framing parts around an error", () => {
    for (const type of ["start", "start-step", "finish-step", "finish", "error", "abort"]) {
      expect(isOutputPart(type)).toBe(false);
    }
    for (const type of [
      "text-start",
      "text-delta",
      "reasoning-delta",
      "tool-call",
      "tool-result",
    ]) {
      expect(isOutputPart(type)).toBe(true);
    }
  });

  it("backs off 500ms then 1500ms within the jitter band", () => {
    for (const random of [0, 0.5, 0.999]) {
      const first = retryDelayMs(GM_PROVIDER_RETRY, 0, undefined, () => random);
      const second = retryDelayMs(GM_PROVIDER_RETRY, 1, undefined, () => random);
      expect(first).toBeGreaterThanOrEqual(400);
      expect(first).toBeLessThanOrEqual(600);
      expect(second).toBeGreaterThanOrEqual(1200);
      expect(second).toBeLessThanOrEqual(1800);
    }
    expect(retryDelayMs(GM_PROVIDER_RETRY, 0, undefined, () => 0.5)).toBe(500);
  });

  it("parses retry-after as ms, seconds, or an HTTP date", () => {
    expect(parseRetryAfterMs({ "retry-after-ms": "250" })).toBe(250);
    expect(parseRetryAfterMs({ "Retry-After": "2" })).toBe(2000);
    const now = Date.parse("2026-11-29T12:00:00Z");
    expect(parseRetryAfterMs({ "retry-after": "Sun, 29 Nov 2026 12:00:03 GMT" }, now)).toBe(3000);
    expect(parseRetryAfterMs({ "retry-after": "soon" })).toBeUndefined();
    expect(parseRetryAfterMs(undefined)).toBeUndefined();
  });
});

describe("withProviderRetry", () => {
  it("retries a 503 once, then returns the success", async () => {
    const { waits, sleep } = recordingSleep();
    const onRetry = vi.fn();
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(503))
      .mockResolvedValueOnce("ok");

    await expect(withProviderRetry(attempt, { sleep, onRetry, random: () => 0.5 })).resolves.toBe(
      "ok"
    );
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(waits).toEqual([500]);
    expect(onRetry).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ retryCount: 1, reason: "http_503", delayMs: 500 })
    );
  });

  it("treats an APICallError the provider flags isRetryable as transient (408, connect failure)", () => {
    expect(apiError(408).isRetryable).toBe(true);
    expect(classifyProviderError(apiError(408))).toMatchObject({
      retryable: true,
      reason: "http_408",
    });
    const connect = new APICallError({
      message: "Cannot connect to API: other side closed",
      url: "https://provider.test/v1/messages",
      requestBodyValues: {},
      isRetryable: true,
      cause: new TypeError("fetch failed"),
    });
    expect(classifyProviderError(connect)).toMatchObject({ retryable: true, reason: "network" });
    const connectReset = new APICallError({
      message: "Cannot connect to API: socket hang up",
      url: "https://provider.test/v1/messages",
      requestBodyValues: {},
      isRetryable: true,
      cause: Object.assign(new Error("socket hang up"), { code: "ECONNRESET" }),
    });
    expect(classifyProviderError(connectReset)).toMatchObject({
      retryable: true,
      reason: "network_ECONNRESET",
    });
  });

  it("retries a 408 and a 'Cannot connect to API' error once each, then succeeds", async () => {
    const { waits, sleep } = recordingSleep();
    const connect = new APICallError({
      message: "Cannot connect to API: other side closed",
      url: "https://provider.test/v1/messages",
      requestBodyValues: {},
      isRetryable: true,
    });
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(408))
      .mockRejectedValueOnce(connect)
      .mockResolvedValueOnce("ok");

    await expect(withProviderRetry(attempt, { sleep, random: () => 0.5 })).resolves.toBe("ok");
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([500, 1500]);
  });

  it("does not retry a 400", async () => {
    const { waits, sleep } = recordingSleep();
    const failure = apiError(400);
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(failure);

    await expect(withProviderRetry(attempt, { sleep })).rejects.toBe(failure);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([]);
  });

  it("does not retry once the signal has aborted, even a transient error", async () => {
    const { waits, sleep } = recordingSleep();
    const abort = new AbortController();
    const failure = apiError(503);
    const attempt = vi.fn(async () => {
      abort.abort();
      throw failure;
    });

    await expect(withProviderRetry(attempt, { sleep, signal: abort.signal })).rejects.toBe(failure);
    expect(attempt).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([]);
  });

  it("does not retry an AbortError", async () => {
    const { sleep } = recordingSleep();
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new DOMException("aborted", "AbortError"));

    await expect(withProviderRetry(attempt, { sleep })).rejects.toThrow("aborted");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("stops waiting and rethrows the provider error when aborted during backoff", async () => {
    const abort = new AbortController();
    const failure = apiError(503);
    const attempt = vi.fn<() => Promise<string>>().mockRejectedValue(failure);
    const turn = withProviderRetry(attempt, { signal: abort.signal });
    await Promise.resolve();
    abort.abort();

    await expect(turn).rejects.toBe(failure);
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("honours retry-after, capped at 5s", async () => {
    const { waits, sleep } = recordingSleep();
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(429, { "retry-after": "2" }))
      .mockRejectedValueOnce(apiError(529, { "retry-after": "30" }))
      .mockResolvedValueOnce("ok");

    await expect(withProviderRetry(attempt, { sleep })).resolves.toBe("ok");
    expect(waits).toEqual([2000, 5000]);
  });

  it("gives up after two retries with the last error", async () => {
    const { waits, sleep } = recordingSleep();
    const last = apiError(502);
    const attempt = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(apiError(503))
      .mockRejectedValueOnce(apiError(503))
      .mockRejectedValueOnce(last);

    await expect(withProviderRetry(attempt, { sleep, random: () => 0.5 })).rejects.toBe(last);
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([500, 1500]);
  });

  it("does not retry an attempt that already streamed", async () => {
    const { sleep } = recordingSleep();
    const failure = apiError(503);
    const attempt = vi.fn(async (tracker: { markStreamed(): void }) => {
      tracker.markStreamed();
      throw failure;
    });

    await expect(withProviderRetry(attempt, { sleep })).rejects.toBe(failure);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});

// ── Through the turn port ───────────────────────────────────────────────

/** Instant backoff so the port tests do not wait on real timers. */
const INSTANT_RETRY: ProviderRetryPolicy = { ...GM_PROVIDER_RETRY, backoffMs: [0, 0] };

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

type ScriptStep =
  | { throws: unknown }
  | {
      text?: string;
      call?: { id: string; name: string; input: Record<string, unknown> };
      /** An error part after the text / tool call. */
      error?: unknown;
    };

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[index++];
      if (!next) throw new Error("Unexpected extra model step");
      if ("throws" in next) throw next.throws;
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      if (next.call) {
        parts.push({
          type: "tool-call",
          toolCallId: next.call.id,
          toolName: next.call.name,
          input: JSON.stringify(next.call.input),
        });
      }
      if (next.error !== undefined) parts.push({ type: "error", error: next.error });
      parts.push({
        type: "finish",
        finishReason: {
          unified: next.call ? "tool-calls" : "stop",
          raw: next.call ? "tool_calls" : "stop",
        },
        usage: {
          inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
      });
      return {
        stream: new ReadableStream<StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  });
}

const echoHandler = vi.fn(async (input: unknown) => {
  const parsed = input as { sessionId: string; value: number };
  return { doubled: parsed.value * 2 };
});

const echoTool: DispatchableSharedTool = {
  name: "host_echo",
  description: "Echo a fixture value",
  inputSchema: z.object({ sessionId: z.string(), value: z.number() }),
  handler: echoHandler,
};

function runTurn(resolve: MockLanguageModelV3, narrate: MockLanguageModelV3, streamed: string[]) {
  return createApiSdkGMTurnPort({ resolve, narrate }, { retryPolicy: INSTANT_RETRY }).run({
    system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
    messages: [{ role: "user", content: "Open the ledger" }],
    tools: [echoTool],
    resolveActiveToolNames: () => ["host_echo"],
    toolContext: { sessionId: "session-owned" } as ToolContext,
    stepCap: 4,
    stream: { delta: (chunk) => streamed.push(chunk), flush: () => {} },
  });
}

function spanAttributes(name: string) {
  const span = spanExporter.getFinishedSpans().find((candidate) => candidate.name === name);
  return span?.attributes;
}

describe("the GM turn port under GM_PROVIDER_RETRY", () => {
  beforeEach(() => {
    echoHandler.mockClear();
  });

  it("retries a RESOLVE 503 before anything streamed, and records it on frame:resolve", async () => {
    const resolve = scriptedModel([
      { throws: apiError(503) },
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      {},
    ]);
    const narrate = scriptedModel([{ text: "The ledger opens." }]);
    const streamed: string[] = [];

    const result = await runTurn(resolve, narrate, streamed);

    expect(result.narration).toBe("The ledger opens.");
    expect(resolve.doStreamCalls).toHaveLength(3);
    expect(echoHandler).toHaveBeenCalledTimes(1);
    expect(spanAttributes("frame:resolve")).toMatchObject({
      "gm.retry_count": 1,
      "gm.retry_reason": "http_503",
    });
    expect(spanAttributes("frame:narrate")?.["gm.retry_count"]).toBeUndefined();
  });

  it("does not retry a RESOLVE 400", async () => {
    const failure = apiError(400);
    const resolve = scriptedModel([{ throws: failure }]);
    const narrate = scriptedModel([]);

    await expect(runTurn(resolve, narrate, [])).rejects.toBe(failure);
    expect(resolve.doStreamCalls).toHaveLength(1);
    expect(spanAttributes("frame:resolve")?.["gm.retry_count"]).toBeUndefined();
  });

  it("retries per step: a 503 on RESOLVE step 2 is retried without re-running step 1's tool", async () => {
    const resolve = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      { throws: apiError(503) },
      { text: "Worked out." },
    ]);
    const narrate = scriptedModel([{ text: "The ledger opens." }]);

    const result = await runTurn(resolve, narrate, []);

    expect(result.narration).toBe("The ledger opens.");
    expect(result.steps).toHaveLength(2);
    expect(resolve.doStreamCalls).toHaveLength(3);
    expect(echoHandler).toHaveBeenCalledTimes(1);
    // The retried step-2 call carries step 1's tool result, unchanged.
    expect(resolve.doStreamCalls[2]?.prompt).toEqual(resolve.doStreamCalls[1]?.prompt);
    expect(spanAttributes("frame:resolve")).toMatchObject({
      "gm.retry_count": 1,
      "gm.retry_reason": "http_503",
    });
    // Step spans number the steps, not the attempts: a retry opens none.
    const stepIndexes = spanExporter
      .getFinishedSpans()
      .filter((span) => span.name === "frame:model_step")
      .map((span) => span.attributes["step.index"]);
    expect(stepIndexes).toEqual([0, 1]);
  });

  it("counts retries across RESOLVE steps on frame:resolve", async () => {
    const resolve = scriptedModel([
      { throws: apiError(529) },
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      { error: { type: "overloaded_error", message: "Overloaded" } },
      {},
    ]);
    const narrate = scriptedModel([{ text: "The ledger opens." }]);

    await runTurn(resolve, narrate, []);

    expect(resolve.doStreamCalls).toHaveLength(4);
    expect(echoHandler).toHaveBeenCalledTimes(1);
    expect(spanAttributes("frame:resolve")).toMatchObject({
      "gm.retry_count": 2,
      "gm.retry_reason": "overloaded",
    });
  });

  it("does not retry a RESOLVE step whose error follows its first output", async () => {
    const resolve = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      { text: "Working it", error: { type: "overloaded_error", message: "Overloaded" } },
      { text: "A replayed step." },
    ]);
    const narrate = scriptedModel([]);

    await expect(runTurn(resolve, narrate, [])).rejects.toThrow("overloaded_error");
    expect(resolve.doStreamCalls).toHaveLength(2);
    expect(spanAttributes("frame:resolve")?.["gm.retry_count"]).toBeUndefined();
  });

  it("does not retry a RESOLVE step's 400 on step 2", async () => {
    const failure = apiError(400);
    const resolve = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      { throws: failure },
      {},
    ]);

    await expect(runTurn(resolve, scriptedModel([]), [])).rejects.toBe(failure);
    expect(resolve.doStreamCalls).toHaveLength(2);
    expect(echoHandler).toHaveBeenCalledTimes(1);
  });

  it("retries a NARRATE 529 before any prose, and records it on frame:narrate", async () => {
    const resolve = scriptedModel([{}]);
    const narrate = scriptedModel([{ throws: apiError(529) }, { text: "The ledger opens." }]);
    const streamed: string[] = [];

    const result = await runTurn(resolve, narrate, streamed);

    expect(result.narration).toBe("The ledger opens.");
    expect(streamed.join("")).toBe("The ledger opens.");
    expect(narrate.doStreamCalls).toHaveLength(2);
    expect(spanAttributes("frame:narrate")).toMatchObject({
      "gm.retry_count": 1,
      "gm.retry_reason": "overloaded",
    });
  });

  it("retries a plain-object overloaded stream error part on RESOLVE before any output", async () => {
    const resolve = scriptedModel([
      { error: { type: "overloaded_error", message: "Overloaded" } },
      {},
    ]);
    const narrate = scriptedModel([{ text: "The ledger opens." }]);

    const result = await runTurn(resolve, narrate, []);

    expect(result.narration).toBe("The ledger opens.");
    expect(resolve.doStreamCalls).toHaveLength(2);
    expect(spanAttributes("frame:resolve")).toMatchObject({
      "gm.retry_count": 1,
      "gm.retry_reason": "overloaded",
    });
  });

  it("retries a plain-object overloaded stream error part on NARRATE before any prose", async () => {
    const resolve = scriptedModel([{}]);
    const narrate = scriptedModel([
      { error: { type: "overloaded_error", message: "Overloaded" } },
      { text: "The ledger opens." },
    ]);
    const streamed: string[] = [];

    const result = await runTurn(resolve, narrate, streamed);

    expect(result.narration).toBe("The ledger opens.");
    expect(streamed.join("")).toBe("The ledger opens.");
    expect(narrate.doStreamCalls).toHaveLength(2);
    expect(spanAttributes("frame:narrate")).toMatchObject({
      "gm.retry_count": 1,
      "gm.retry_reason": "overloaded",
    });
  });

  it("does not retry a NARRATE error after the first streamed delta", async () => {
    const resolve = scriptedModel([{}]);
    const narrate = scriptedModel([
      { text: "The ledger", error: { type: "overloaded_error", message: "Overloaded" } },
      { text: "A replayed ledger." },
    ]);
    const streamed: string[] = [];

    await expect(runTurn(resolve, narrate, streamed)).rejects.toThrow("overloaded_error");
    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(streamed.join("")).toBe("The ledger");
    expect(spanAttributes("frame:narrate")?.["gm.retry_count"]).toBeUndefined();
  });

  it("is the only retry layer: three 503s fail the turn after exactly three calls", async () => {
    // Were the AI SDK's own retries (default 2) still on underneath, the
    // fourth scripted call would succeed and the turn would not fail.
    const last = apiError(503);
    const resolve = scriptedModel([
      { throws: apiError(503) },
      { throws: apiError(503) },
      { throws: last },
      {},
    ]);
    const narrate = scriptedModel([
      { throws: apiError(503) },
      { throws: apiError(503) },
      { throws: apiError(503) },
      { text: "Too late." },
    ]);

    await expect(runTurn(resolve, scriptedModel([]), [])).rejects.toBe(last);
    expect(resolve.doStreamCalls).toHaveLength(3);
    expect(spanAttributes("frame:resolve")).toMatchObject({ "gm.retry_count": 2 });

    spanExporter.reset();
    await expect(runTurn(scriptedModel([{}]), narrate, [])).rejects.toBeInstanceOf(APICallError);
    expect(narrate.doStreamCalls).toHaveLength(3);
    expect(spanAttributes("frame:narrate")).toMatchObject({ "gm.retry_count": 2 });
  });
});
