/** Characterization golden for the active API implementation of HostGMTurnPort. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { z } from "zod";
import { endChatTurnSpan, startChatTurnSpan } from "@mythxengine/agents";
import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../../lib/guarded-tool-dispatch";
import { toAISDKTools } from "../../../lib/tool-adapter";
import { CLAUDE_CODE_IDENTITY, withClaudeCodeIdentity } from "../../../lib/claude-code-identity";
import { createApiSdkGMTurnPort } from "../api-sdk-turn";

// Child-span telemetry (#863 phase 0) is asserted against an in-memory
// exporter. NodeTracerProvider.register() also installs the async-hooks
// context manager, so spans parent through the active OTel context the
// same way they do under the real instrumentation setup.
const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

beforeEach(() => {
  spanExporter.reset();
  // Deterministic baseline: getTelemetryConfig reads these at call time, so a
  // dev machine with real Langfuse credentials must not flip the AI SDK's
  // telemetry on in the characterization tests. Credential-enabled tests
  // stub real values on top of this.
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
  vi.stubEnv("MYTHX_TRACE_CONTENT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

interface ScriptStep {
  text?: string;
  call?: { id: string; name: string; input: Record<string, unknown> };
  error?: unknown;
}

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[index++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (next.error !== undefined) {
        parts.push({ type: "error", error: next.error });
      } else if (next.text) {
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

const echoTool: DispatchableSharedTool = {
  name: "host_echo",
  description: "Echo a fixture value",
  inputSchema: z.object({ sessionId: z.string(), value: z.number() }),
  async handler(input) {
    const parsed = input as { sessionId: string; value: number };
    return { sessionId: parsed.sessionId, doubled: parsed.value * 2 };
  },
};

function promptShape(model: MockLanguageModelV3) {
  return model.doStreamCalls.map((call) => ({
    toolChoice: call.toolChoice,
    toolNames: call.tools?.map((tool) => tool.name),
    messages: call.prompt.map((message) => ({
      role: message.role,
      // Surface the Anthropic cache breakpoint so the golden records which
      // blocks the provider is told to cache (#907).
      ...(message.providerOptions ? { providerOptions: message.providerOptions } : {}),
      content:
        typeof message.content === "string"
          ? message.content
          : message.content.map((part) =>
              "text" in part
                ? { type: part.type, text: part.text }
                : "toolName" in part
                  ? { type: part.type, toolName: part.toolName, toolCallId: part.toolCallId }
                  : { type: part.type }
            ),
    })),
  }));
}

/** The Anthropic ephemeral-cache marker a message is carrying, if any. */
function cacheControlOf(message: { providerOptions?: Record<string, unknown> }): unknown {
  const anthropic = message.providerOptions?.anthropic as
    | { cacheControl?: unknown }
    | undefined;
  return anthropic?.cacheControl;
}

/** How many prompt messages carry an Anthropic cache breakpoint. */
function countCacheBreakpoints(prompt: ReadonlyArray<{ providerOptions?: Record<string, unknown> }>) {
  return prompt.filter((message) => cacheControlOf(message) !== undefined).length;
}

describe("API SDK host GM-turn port", () => {
  it("matches the recorded prompt, history, tool, narration, and result contract", async () => {
    const model = scriptedModel([
      {
        text: "I will inspect the hidden ledger before answering.",
        call: { id: "call-1", name: "host_echo", input: { sessionId: "model-made", value: 4 } },
      },
      { text: "The ledger snaps shut beneath your hand." },
    ]);
    const streamed: string[] = [];
    let flushes = 0;
    const abort = new AbortController();
    const executeTool = vi.fn((call: { execute: () => Promise<unknown> }) => call.execute());

    const result = await createApiSdkGMTurnPort(model).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [
        { role: "user", content: "Earlier intent" },
        { role: "assistant", content: "Earlier narration" },
        { role: "user", content: "Open the ledger" },
      ],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo", "not_registered"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      executeTool,
      signal: abort.signal,
      stepCap: 4,
      stream: {
        delta: (chunk) => streamed.push(chunk),
        flush: () => {
          flushes += 1;
        },
      },
    });

    const observed = {
      transport: createApiSdkGMTurnPort(model).transport,
      result,
      streamed,
      flushes,
      providerCalls: promptShape(model),
    };
    await expect(`${JSON.stringify(observed, null, 2)}\n`).toMatchFileSnapshot(
      "./__goldens__/api-sdk-turn.json"
    );

    // These remain direct assertions so updating a golden cannot bless the
    // two highest-risk regressions: leaking tool preamble or trusting a model
    // supplied session id.
    expect(streamed.join("")).not.toContain("hidden ledger");
    expect(result.steps[0].toolResults[0].output).toEqual({
      sessionId: "session-owned",
      doubled: 8,
    });
    expect(executeTool).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        toolCallId: "call-1",
        tool: echoTool,
        input: { sessionId: "session-owned", value: 4 },
      })
    );
    expect(model.doStreamCalls[0].abortSignal).toBe(abort.signal);
  });

  it("keeps cap metadata while recovering tool-only narration without tools", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort(model).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 2,
      stream: { delta: (chunk) => streamed.push(chunk), flush: () => {} },
    });

    expect(result).toMatchObject({
      outcome: "capped",
      finishReason: "tool-calls",
      narration: "Two brass counters settle on the table.",
      toolsUsed: ["host_echo", "host_echo"],
    });
    expect(model.doStreamCalls).toHaveLength(3);
    expect(model.doStreamCalls[2].toolChoice).toEqual({ type: "none" });
    expect(model.doStreamCalls[2].tools).toEqual([]);
    expect(streamed.join("")).toBe("Two brass counters settle on the table.");
  });

  it("propagates a provider stream error after flushing buffered output", async () => {
    const failure = new Error("Synthetic provider stream failure");
    const model = scriptedModel([{ error: failure }]);
    const streamed: string[] = [];
    let flushes = 0;

    const turn = createApiSdkGMTurnPort(model).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Open the ledger" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 2,
      stream: {
        delta: (chunk) => streamed.push(chunk),
        flush: () => {
          flushes += 1;
        },
      },
    });

    await expect(turn).rejects.toBe(failure);
    expect(streamed).toEqual([]);
    expect(flushes).toBe(1);
  });

  it("serializes a non-Error stream failure instead of throwing [object Object]", async () => {
    const model = scriptedModel([{ error: { code: "rate_limit", retryAfter: 5 } }]);

    const turn = createApiSdkGMTurnPort(model).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Open the ledger" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 2,
      stream: { delta: () => {}, flush: () => {} },
    });

    await expect(turn).rejects.toThrow('{"code":"rate_limit","retryAfter":5}');
  });
});

describe("GM-turn child telemetry", () => {
  it("emits frame:model_step and frame:tool spans under the active turn span", async () => {
    const model = scriptedModel([
      {
        text: "I will inspect the hidden ledger before answering.",
        call: { id: "call-1", name: "host_echo", input: { sessionId: "model-made", value: 4 } },
      },
      { text: "The ledger snaps shut beneath your hand." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    const result = await turn.runInContext(() =>
      createApiSdkGMTurnPort(model).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Open the ledger" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 4,
        stream: { delta: () => {}, flush: () => {} },
      })
    );
    endChatTurnSpan(turn.span, "ok");

    expect(result.narration).toBe("The ledger snaps shut beneath your hand.");

    const spans = spanExporter.getFinishedSpans();
    const modelSteps = spans.filter((span) => span.name === "frame:model_step");
    expect(
      modelSteps.map((span) => ({
        index: span.attributes["step.index"],
        toolNames: span.attributes["step.tool_names"],
        phase: span.attributes["frame.phase"],
      }))
    ).toEqual([
      { index: 0, toolNames: "host_echo", phase: "RESOLVE" },
      { index: 1, toolNames: "(none)", phase: "RESOLVE" },
    ]);

    // Each step records its outcome as the Langfuse observation output, so
    // the trace shows why a step ended instead of `Output: undefined`.
    expect(
      modelSteps.map((span) => JSON.parse(String(span.attributes["langfuse.observation.output"])))
    ).toEqual([
      { finishReason: "tool-calls", toolCalls: ["host_echo"] },
      { finishReason: "stop", toolCalls: [] },
    ]);

    const toolSpans = spans.filter((span) => span.name === "frame:tool");
    expect(toolSpans).toHaveLength(1);
    expect(toolSpans[0].attributes["tool.name"]).toBe("host_echo");
    expect(toolSpans[0].attributes["frame.phase"]).toBe("RESOLVE");
    expect(toolSpans[0].status.code).toBe(SpanStatusCode.OK);

    // Children parent to the active chat:turn context, which also records
    // that no recovery pass ran.
    const parent = spans.find((span) => span.name === "chat:turn");
    expect(parent).toBeDefined();
    for (const child of [...modelSteps, ...toolSpans]) {
      expect(child.parentSpanContext?.spanId).toBe(parent?.spanContext().spanId);
    }
    expect(parent?.attributes["frame.recovery_pass"]).toBe(false);
  });

  it("wraps the tool-only recovery pass in frame:narration_recovery", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    const result = await turn.runInContext(() =>
      createApiSdkGMTurnPort(model).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
      })
    );
    endChatTurnSpan(turn.span, "ok");

    expect(result.narration).toBe("Two brass counters settle on the table.");

    const spans = spanExporter.getFinishedSpans();
    const recovery = spans.filter((span) => span.name === "frame:narration_recovery");
    expect(recovery).toHaveLength(1);
    expect(recovery[0].attributes["frame.phase"]).toBe("NARRATE");
    expect(recovery[0].status.code).toBe(SpanStatusCode.OK);
    // The tool-disabled continuation is not a model step: only the two
    // tool steps of the main loop are counted.
    expect(spans.filter((span) => span.name === "frame:model_step")).toHaveLength(2);

    const parent = spans.find((span) => span.name === "chat:turn");
    expect(parent?.attributes["frame.recovery_pass"]).toBe(true);
    expect(recovery[0].parentSpanContext?.spanId).toBe(parent?.spanContext().spanId);
  });

  it("ends the frame:tool span and propagates the error when a tool throws", async () => {
    const failure = new Error("Synthetic tool failure");
    // Handler throws become bounded denial results by design (see
    // guarded-tool-dispatch), so the propagating throw is a gate throw —
    // the path the adapter must rethrow unchanged.
    const throwingTool: DispatchableSharedTool = {
      ...echoTool,
      name: "host_throws",
      gate: () => {
        throw failure;
      },
    };
    const tools = toAISDKTools(
      [throwingTool],
      { sessionId: "session-owned" } as ToolContext,
      undefined,
      { name: "frame:tool", phase: "RESOLVE" }
    );
    await expect(
      tools.host_throws.execute?.(
        { sessionId: "session-owned", value: 1 },
        { toolCallId: "call-throw", messages: [] }
      )
    ).rejects.toBe(failure);

    const toolSpans = spanExporter.getFinishedSpans().filter((span) => span.name === "frame:tool");
    expect(toolSpans).toHaveLength(1);
    expect(toolSpans[0].attributes["tool.name"]).toBe("host_throws");
    expect(toolSpans[0].status.code).toBe(SpanStatusCode.ERROR);
  });

  it("emits no frame:tool span when toAISDKTools gets no span option (world-gen path)", async () => {
    const tools = toAISDKTools([echoTool], { sessionId: "session-owned" } as ToolContext);
    await expect(
      tools.host_echo.execute?.(
        { sessionId: "session-owned", value: 2 },
        { toolCallId: "call-plain", messages: [] }
      )
    ).resolves.toEqual({ sessionId: "session-owned", doubled: 4 });

    expect(
      spanExporter.getFinishedSpans().filter((span) => span.name === "frame:tool")
    ).toHaveLength(0);
  });
});

describe("GM-turn streamText telemetry (Langfuse generations)", () => {
  it("enables experimental_telemetry on both streamText calls when credentials are set", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
    // Tool-only turn so the narration-recovery pass also runs: one request
    // exercises both streamText call sites.
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    await turn.runInContext(() =>
      createApiSdkGMTurnPort(model).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
        turn: 7,
      })
    );
    endChatTurnSpan(turn.span, "ok");

    const spans = spanExporter.getFinishedSpans();
    const aiSpans = spans.filter((span) => span.name === "ai.streamText");
    const functionIds = aiSpans.map((span) => span.attributes["ai.telemetry.functionId"]);
    expect(functionIds).toContain("frame-turn");
    expect(functionIds).toContain("frame-narration-recovery");

    // Every generation carries the session + turn and nests inside the
    // chat:turn trace instead of starting a trace of its own.
    const parent = spans.find((span) => span.name === "chat:turn");
    expect(parent).toBeDefined();
    for (const span of aiSpans) {
      expect(span.attributes["ai.telemetry.metadata.sessionId"]).toBe("session-owned");
      expect(span.attributes["ai.telemetry.metadata.turn"]).toBe(7);
      expect(span.spanContext().traceId).toBe(parent?.spanContext().traceId);
    }

    // The per-call LLM spans the Langfuse exporter turns into generations.
    expect(spans.some((span) => span.name === "ai.streamText.doStream")).toBe(true);

    // Positive control for the incognito test below: with the switch on
    // (default), the generations carry prompt and response content.
    const allAiKeys = spans
      .filter((span) => span.name.startsWith("ai."))
      .flatMap((span) => Object.keys(span.attributes));
    expect(allAiKeys.some((key) => key.startsWith("ai.prompt"))).toBe(true);
    expect(allAiKeys.some((key) => key.startsWith("ai.response"))).toBe(true);
  });

  it("keeps generations but records no content when MYTHX_TRACE_CONTENT=false", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
    vi.stubEnv("MYTHX_TRACE_CONTENT", "false");
    // Tool-only turn again, so the incognito switch is proven on both
    // streamText call sites (the turn and the narration recovery).
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    await turn.runInContext(() =>
      createApiSdkGMTurnPort(model).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
        turn: 7,
      })
    );
    endChatTurnSpan(turn.span, "ok");

    const spans = spanExporter.getFinishedSpans();
    const aiSpans = spans.filter((span) => span.name.startsWith("ai."));

    // Structure survives: both call sites still emit their generations…
    const functionIds = spans
      .filter((span) => span.name === "ai.streamText")
      .map((span) => span.attributes["ai.telemetry.functionId"]);
    expect(functionIds).toContain("frame-turn");
    expect(functionIds).toContain("frame-narration-recovery");
    // …with token usage intact (the incognito switch keeps timing + usage).
    const allAiKeys = aiSpans.flatMap((span) => Object.keys(span.attributes));
    expect(allAiKeys.some((key) => key.includes("usage"))).toBe(true);

    // …but no prompt or completion content leaves the process.
    const contentKeys = allAiKeys.filter(
      (key) =>
        key === "ai.prompt" ||
        key.startsWith("ai.prompt.") ||
        ["ai.response.text", "ai.response.object", "ai.response.toolCalls"].includes(key) ||
        key.startsWith("ai.toolCall.args") ||
        key.startsWith("ai.toolCall.result") ||
        key.startsWith("gen_ai.prompt") ||
        key.startsWith("gen_ai.completion")
    );
    expect(contentKeys).toEqual([]);
  });

  it("leaves AI SDK telemetry disabled without Langfuse credentials", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    await turn.runInContext(() =>
      createApiSdkGMTurnPort(model).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
        turn: 7,
      })
    );
    endChatTurnSpan(turn.span, "ok");

    const spans = spanExporter.getFinishedSpans();
    expect(spans.filter((span) => span.name.startsWith("ai."))).toHaveLength(0);
    // Control: our own child spans still exported, so the empty filter above
    // proves telemetry was off rather than the exporter being broken.
    expect(spans.filter((span) => span.name === "frame:model_step").length).toBeGreaterThan(0);
  });
});

describe("GM-turn Anthropic prompt caching (#907)", () => {
  it("caches the stable system block and leaves the per-turn block uncached", async () => {
    const model = scriptedModel([{ text: "The lantern gutters once and holds." }]);

    await createApiSdkGMTurnPort(model).run({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Look around" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: () => {}, flush: () => {} },
    });

    const systemBlocks = model.doStreamCalls[0].prompt.filter(
      (message) => message.role === "system"
    );
    // Two ordered blocks: the stable one first, carrying the breakpoint, then
    // the per-turn one with none.
    expect(systemBlocks.map((message) => message.content)).toEqual([
      "STABLE pinned rules",
      "PER-TURN snapshot",
    ]);
    expect(cacheControlOf(systemBlocks[0])).toEqual({ type: "ephemeral" });
    expect(cacheControlOf(systemBlocks[1])).toBeUndefined();
  });

  it("moves the message breakpoint onto the last step-2 message, two markers at most", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { text: "The counters settle on the table." },
    ]);

    await createApiSdkGMTurnPort(model).run({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: () => {}, flush: () => {} },
    });

    const step2 = model.doStreamCalls[1].prompt;
    // The breakpoint walked forward onto the final message (the tool result),
    // so step 2 reads step 1's transcript from cache.
    const lastMessage = step2[step2.length - 1];
    expect(lastMessage.role).toBe("tool");
    expect(cacheControlOf(lastMessage)).toEqual({ type: "ephemeral" });
    // The earlier user message no longer carries the stale step-1 breakpoint…
    const userMessage = step2.find((message) => message.role === "user");
    expect(cacheControlOf(userMessage ?? {})).toBeUndefined();
    // …leaving exactly two: the stable system block plus the trailing message.
    // Anthropic rejects a request with more than four.
    expect(countCacheBreakpoints(step2)).toBe(2);
  });

  it("keeps the Claude Code identity as system[0] with the cache breakpoint after it", async () => {
    const model = scriptedModel([{ text: "The door swings inward." }]);

    // The OAuth path wraps the model so the identity is prepended as its own
    // leading system block; the GM blocks (and their breakpoint) follow it.
    await createApiSdkGMTurnPort(withClaudeCodeIdentity(model)).run({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Open the door" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: () => {}, flush: () => {} },
    });

    const systemBlocks = model.doStreamCalls[0].prompt.filter(
      (message) => message.role === "system"
    );
    expect(systemBlocks.map((message) => message.content)).toEqual([
      CLAUDE_CODE_IDENTITY,
      "STABLE pinned rules",
      "PER-TURN snapshot",
    ]);
    // The identity itself stays uncached; the breakpoint sits on the stable
    // GM block immediately after it.
    expect(cacheControlOf(systemBlocks[0])).toBeUndefined();
    expect(cacheControlOf(systemBlocks[1])).toEqual({ type: "ephemeral" });
    expect(cacheControlOf(systemBlocks[2])).toBeUndefined();
  });
});
