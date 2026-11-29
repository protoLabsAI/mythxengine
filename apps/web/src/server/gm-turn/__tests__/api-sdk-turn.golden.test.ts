/** Characterization golden for the active API implementation of HostGMTurnPort. */

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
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
import { createApiSdkGMTurnPort, NARRATE_PROMPT } from "../api-sdk-turn";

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
  finishReason?: "stop" | "length";
  /** Overrides the default usage (5 in, 0 cache read/write). */
  inputTokens?: Partial<FinishPart["usage"]["inputTokens"]>;
  providerMetadata?: Record<string, Record<string, number>>;
}

type FinishPart = Extract<StreamPart, { type: "finish" }>;

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[index++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      // Text streams before an error, so a step can fail mid-prose.
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      if (next.error !== undefined) {
        parts.push({ type: "error", error: next.error });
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
          unified: next.call ? "tool-calls" : (next.finishReason ?? "stop"),
          raw: next.call ? "tool_calls" : (next.finishReason ?? "stop"),
        },
        usage: {
          inputTokens: next.inputTokens
            ? {
                total: next.inputTokens.total,
                noCache: next.inputTokens.noCache,
                cacheRead: next.inputTokens.cacheRead,
                cacheWrite: next.inputTokens.cacheWrite,
              }
            : { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 5, text: 5, reasoning: 0 },
        },
        ...(next.providerMetadata
          ? { providerMetadata: next.providerMetadata as FinishPart["providerMetadata"] }
          : {}),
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
  const anthropic = message.providerOptions?.anthropic as { cacheControl?: unknown } | undefined;
  return anthropic?.cacheControl;
}

/** How many prompt messages carry an Anthropic cache breakpoint. */
function countCacheBreakpoints(
  prompt: ReadonlyArray<{ providerOptions?: Record<string, unknown> }>
) {
  return prompt.filter((message) => cacheControlOf(message) !== undefined).length;
}

describe("API SDK host GM-turn port", () => {
  it("matches the recorded prompt, history, tool, narration, and result contract", async () => {
    const model = scriptedModel([
      {
        text: "I will inspect the hidden ledger before answering.",
        call: { id: "call-1", name: "host_echo", input: { sessionId: "model-made", value: 4 } },
      },
      // RESOLVE prose after the last tool call: still working-out.
      { text: "The ledger balances; the margin note is the clue." },
      // NARRATE: the only player-facing text.
      { text: "The ledger snaps shut beneath your hand." },
    ]);
    const streamed: string[] = [];
    let flushes = 0;
    const abort = new AbortController();
    const executeTool = vi.fn((call: { execute: () => Promise<unknown> }) => call.execute());

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
      transport: createApiSdkGMTurnPort({ resolve: model, narrate: model }).transport,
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
    expect(streamed.join("")).toBe("The ledger snaps shut beneath your hand.");
    expect(result.narration).toBe("The ledger snaps shut beneath your hand.");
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

  it("still runs NARRATE without tools after a RESOLVE that hits the step cap", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
      finishReason: "stop",
      narration: "Two brass counters settle on the table.",
      toolsUsed: ["host_echo", "host_echo"],
    });
    expect(model.doStreamCalls).toHaveLength(3);
    expect(model.doStreamCalls[2].toolChoice).toEqual({ type: "none" });
    expect(model.doStreamCalls[2].tools).toEqual([]);
    expect(streamed.join("")).toBe("Two brass counters settle on the table.");
  });

  it("streams no RESOLVE text — narration is the NARRATE call's text only", async () => {
    const rollTool: DispatchableSharedTool = { ...echoTool, name: "roll_test" };
    const model = scriptedModel([
      // RESOLVE step 1: prose alongside a roll.
      {
        text: "Rolling WIT against the lock first.",
        call: { id: "call-1", name: "roll_test", input: { sessionId: "wrong", value: 3 } },
      },
      // RESOLVE step 2: prose with no tool call — under the old single loop
      // this became the narration.
      { text: "The roll is a partial; the lock gives but the bell rings." },
      // NARRATE.
      { text: "The lock gives with a cough of rust. Somewhere above, a bell answers." },
    ]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Pick the lock" }],
      tools: [rollTool],
      resolveActiveToolNames: () => ["roll_test"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: (chunk) => streamed.push(chunk), flush: () => {} },
    });

    const narrate = "The lock gives with a cough of rust. Somewhere above, a bell answers.";
    expect(streamed.join("")).toBe(narrate);
    expect(result.narration).toBe(narrate);
    expect(result).toMatchObject({ outcome: "ok", finishReason: "stop", toolsUsed: ["roll_test"] });
    // RESOLVE's prose is kept as step text (working-out), never as narration.
    expect(result.steps.map((step) => step.text)).toEqual([
      "Rolling WIT against the lock first.",
      "The roll is a partial; the lock gives but the bell rings.",
    ]);

    // Two RESOLVE steps, then exactly one NARRATE call: tool-disabled, even
    // though RESOLVE already wrote prose.
    expect(model.doStreamCalls).toHaveLength(3);
    expect(model.doStreamCalls[0].tools?.map((tool) => tool.name)).toEqual(["roll_test"]);
    const narrateCall = model.doStreamCalls[2];
    expect(narrateCall.toolChoice).toEqual({ type: "none" });
    expect(narrateCall.tools).toEqual([]);
    // NARRATE reads the RESOLVE transcript, then the narrate prompt.
    const lastMessage = narrateCall.prompt[narrateCall.prompt.length - 1];
    expect(lastMessage.role).toBe("user");
    expect(JSON.stringify(lastMessage.content)).toContain(NARRATE_PROMPT);
    expect(narrateCall.prompt.some((message) => message.role === "tool")).toBe(true);
  });

  it("rejects the turn when NARRATE errors after streaming a delta", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      {},
      { text: "The ledger", error: new Error("Synthetic NARRATE failure") },
    ]);
    const streamed: string[] = [];
    let flushes = 0;

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 4,
        stream: {
          delta: (chunk) => streamed.push(chunk),
          flush: () => {
            flushes += 1;
          },
        },
      })
    ).rejects.toThrow("Synthetic NARRATE failure");

    // The partial prose did reach the client; the port rejects rather than
    // returning a narration (empty or otherwise) the host would commit.
    expect(streamed.join("")).toBe("The ledger");
    expect(flushes).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      "[api-sdk-turn] NARRATE call failed:",
      expect.objectContaining({ message: "Synthetic NARRATE failure" })
    );
    warn.mockRestore();
  });

  it("reports NARRATE's finish reason, so a NARRATE cut off at the token limit is 'length'", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      {},
      { text: "The ledger snaps shut and", finishReason: "length" },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: () => {}, flush: () => {} },
    });

    expect(result).toMatchObject({
      finishReason: "length",
      outcome: "ok",
      narration: "The ledger snaps shut and",
    });
  });

  it("keeps outcome 'capped' when RESOLVE hits the cap and NARRATE stops at the token limit", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { text: "Two brass", finishReason: "length" },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
      system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 1,
      stream: { delta: () => {}, flush: () => {} },
    });

    expect(result).toMatchObject({ outcome: "capped", finishReason: "length" });
  });

  it("propagates a provider stream error after flushing buffered output", async () => {
    const failure = new Error("Synthetic provider stream failure");
    const model = scriptedModel([{ error: failure }]);
    const streamed: string[] = [];
    let flushes = 0;

    const turn = createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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

    const turn = createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
      { text: "The ledger balances." },
      { text: "The ledger snaps shut beneath your hand." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    const result = await turn.runInContext(() =>
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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

    // One RESOLVE span and one NARRATE span per turn, both ended OK.
    const resolve = spans.filter((span) => span.name === "frame:resolve");
    const narrate = spans.filter((span) => span.name === "frame:narrate");
    expect(resolve).toHaveLength(1);
    expect(resolve[0].attributes["frame.phase"]).toBe("RESOLVE");
    expect(resolve[0].attributes["frame.outcome"]).toBe("ok");
    expect(resolve[0].status.code).toBe(SpanStatusCode.OK);
    expect(narrate).toHaveLength(1);
    expect(narrate[0].attributes["frame.phase"]).toBe("NARRATE");
    expect(narrate[0].status.code).toBe(SpanStatusCode.OK);
    // NARRATE starts only after RESOLVE has ended. OTel hrTime carries
    // sub-millisecond float error, so compare with a 1 ms tolerance.
    const endMs = (t: [number, number]) => t[0] * 1e3 + t[1] / 1e6;
    expect(endMs(narrate[0].startTime)).toBeGreaterThanOrEqual(endMs(resolve[0].endTime) - 1);

    // Children parent to the active chat:turn context.
    const parent = spans.find((span) => span.name === "chat:turn");
    expect(parent).toBeDefined();
    for (const child of [...modelSteps, ...toolSpans, ...resolve, ...narrate]) {
      expect(child.parentSpanContext?.spanId).toBe(parent?.spanContext().spanId);
    }
  });

  it("wraps NARRATE in frame:narrate after a capped RESOLVE", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    const result = await turn.runInContext(() =>
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
    const narrate = spans.filter((span) => span.name === "frame:narrate");
    expect(narrate).toHaveLength(1);
    expect(narrate[0].attributes["frame.phase"]).toBe("NARRATE");
    expect(narrate[0].status.code).toBe(SpanStatusCode.OK);
    const [resolve] = spans.filter((span) => span.name === "frame:resolve");
    expect(resolve.attributes["frame.outcome"]).toBe("capped");
    expect(resolve.status.code).toBe(SpanStatusCode.OK);
    // The tool-disabled NARRATE call is not a model step: only the two
    // tool steps of RESOLVE are counted.
    expect(spans.filter((span) => span.name === "frame:model_step")).toHaveLength(2);

    const parent = spans.find((span) => span.name === "chat:turn");
    expect(narrate[0].parentSpanContext?.spanId).toBe(parent?.spanContext().spanId);
  });

  it("ends frame:resolve with an error and opens no NARRATE on a RESOLVE provider error", async () => {
    const failure = new Error("Synthetic provider stream failure");
    const model = scriptedModel([{ error: failure }]);

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Open the ledger" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
      })
    ).rejects.toBe(failure);

    const spans = spanExporter.getFinishedSpans();
    const resolve = spans.filter((span) => span.name === "frame:resolve");
    expect(resolve).toHaveLength(1);
    expect(resolve[0].status.code).toBe(SpanStatusCode.ERROR);
    expect(spans.filter((span) => span.name === "frame:narrate")).toHaveLength(0);
    expect(model.doStreamCalls).toHaveLength(1);
  });

  it("ends frame:narrate with an error on a NARRATE provider error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const model = scriptedModel([{}, { error: new Error("Synthetic NARRATE failure") }]);

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Open the ledger" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 2,
        stream: { delta: () => {}, flush: () => {} },
      })
    ).rejects.toThrow("Synthetic NARRATE failure");

    const spans = spanExporter.getFinishedSpans();
    const [resolve] = spans.filter((span) => span.name === "frame:resolve");
    expect(resolve.status.code).toBe(SpanStatusCode.OK);
    const narrate = spans.filter((span) => span.name === "frame:narrate");
    expect(narrate).toHaveLength(1);
    expect(narrate[0].status.code).toBe(SpanStatusCode.ERROR);
    vi.mocked(console.warn).mockRestore();
  });

  it("ends frame:resolve and throws when the turn aborts during RESOLVE", async () => {
    const abort = new AbortController();
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { text: "Never reached." },
    ]);

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        // The player cancels while the tool runs.
        executeTool: async (call: { execute: () => Promise<unknown> }) => {
          const output = await call.execute();
          abort.abort(new Error("Synthetic abort"));
          return output;
        },
        signal: abort.signal,
        stepCap: 4,
        stream: { delta: () => {}, flush: () => {} },
      })
    ).rejects.toBeDefined();

    const spans = spanExporter.getFinishedSpans();
    expect(spans.filter((span) => span.name === "frame:resolve")).toHaveLength(1);
    // No NARRATE provider call is made once the turn is aborted.
    expect(model.doStreamCalls.every((call) => call.toolChoice?.type !== "none")).toBe(true);
    for (const narrate of spans.filter((span) => span.name === "frame:narrate")) {
      expect(narrate.status.code).toBe(SpanStatusCode.ERROR);
    }
  });

  it("ends frame:narrate with an error and throws when the turn aborts during NARRATE", async () => {
    const abort = new AbortController();
    const inner = scriptedModel([{}, { text: "The quay falls quiet." }]);
    // The player cancels the moment NARRATE starts.
    const model = new MockLanguageModelV3({
      doStream: async (options) => {
        if (options.toolChoice?.type === "none") abort.abort(new Error("Synthetic abort"));
        return inner.doStream(options);
      },
    });
    const streamed: string[] = [];

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
        messages: [{ role: "user", content: "Look around" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        signal: abort.signal,
        stepCap: 4,
        stream: { delta: (chunk) => streamed.push(chunk), flush: () => {} },
      })
    ).rejects.toBeDefined();

    const spans = spanExporter.getFinishedSpans();
    const [resolve] = spans.filter((span) => span.name === "frame:resolve");
    expect(resolve.status.code).toBe(SpanStatusCode.OK);
    const narrate = spans.filter((span) => span.name === "frame:narrate");
    expect(narrate).toHaveLength(1);
    expect(narrate[0].status.code).toBe(SpanStatusCode.ERROR);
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
    // One turn exercises both streamText call sites: RESOLVE and NARRATE.
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    await turn.runInContext(() =>
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
    expect(functionIds).toContain("frame-narrate");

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
    // The incognito switch is proven on both streamText call sites
    // (RESOLVE and NARRATE).
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Two brass counters settle on the table." },
    ]);
    const turn = startChatTurnSpan("session-owned", {});
    await turn.runInContext(() =>
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
    expect(functionIds).toContain("frame-narrate");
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
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
    const model = scriptedModel([{}, { text: "The lantern gutters once and holds." }]);

    await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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
      {},
      { text: "The counters settle on the table." },
    ]);

    await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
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

  it("gives NARRATE the same system blocks and a trailing breakpoint on its prompt", async () => {
    const model = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      {},
      { text: "The counters settle on the table." },
    ]);

    await createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: () => {}, flush: () => {} },
    });

    const systemOf = (call: number) =>
      model.doStreamCalls[call].prompt.filter((message) => message.role === "system");
    // Byte-identical system blocks, so NARRATE shares RESOLVE's cached prefix.
    expect(systemOf(2)).toEqual(systemOf(0));
    const narrate = model.doStreamCalls[2].prompt;
    const lastMessage = narrate[narrate.length - 1];
    expect(lastMessage.role).toBe("user");
    expect(cacheControlOf(lastMessage)).toEqual({ type: "ephemeral" });
    expect(countCacheBreakpoints(narrate)).toBe(2);
  });

  it("keeps the Claude Code identity as system[0] with the cache breakpoint after it", async () => {
    const model = scriptedModel([{}, { text: "The door swings inward." }]);

    // The OAuth path wraps the model so the identity is prepended as its own
    // leading system block; the GM blocks (and their breakpoint) follow it.
    await createApiSdkGMTurnPort({
      resolve: withClaudeCodeIdentity(model),
      narrate: withClaudeCodeIdentity(model),
    }).run({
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

describe("separate RESOLVE and NARRATE models (#863 latency)", () => {
  it("sends every RESOLVE step to the resolve model and the NARRATE call to the narrate model", async () => {
    const resolve = scriptedModel([
      { call: { id: "call-1", name: "host_echo", input: { sessionId: "wrong", value: 1 } } },
      { call: { id: "call-2", name: "host_echo", input: { sessionId: "wrong", value: 2 } } },
      { text: "Working-out, never narration." },
    ]);
    const narrate = scriptedModel([{ text: "The counters settle on the table." }]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Count them" }],
      tools: [echoTool],
      resolveActiveToolNames: () => ["host_echo"],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stepCap: 4,
      stream: { delta: (text) => streamed.push(text), flush: () => {} },
    });

    // All three RESOLVE steps on the resolve model, none of them NARRATE.
    expect(resolve.doStreamCalls).toHaveLength(3);
    for (const call of resolve.doStreamCalls) {
      expect(call.toolChoice).not.toEqual({ type: "none" });
      expect(JSON.stringify(call.prompt)).not.toContain(NARRATE_PROMPT);
    }
    // Exactly one call on the narrate model: NARRATE, tool-disabled, over the
    // RESOLVE transcript plus the NARRATE prompt.
    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(narrate.doStreamCalls[0].toolChoice).toEqual({ type: "none" });
    expect(JSON.stringify(narrate.doStreamCalls[0].prompt)).toContain(NARRATE_PROMPT);
    expect(result.narration).toBe("The counters settle on the table.");
    expect(streamed.join("")).toBe("The counters settle on the table.");
  });

  it("narrates a resumed turn on the narrate model only", async () => {
    const resolve = scriptedModel([]);
    const narrate = scriptedModel([{ text: "The pick slips." }]);
    const port = createApiSdkGMTurnPort({ resolve, narrate });

    const result = await port.narrate!({
      system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
      messages: [{ role: "user", content: "Pick the lock" }],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stream: { delta: () => {}, flush: () => {} },
    });

    expect(resolve.doStreamCalls).toHaveLength(0);
    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(result.narration).toBe("The pick slips.");
  });
});

describe("the standalone narrate port method (resume after DECIDE, #1187)", () => {
  const narrateRequest = (
    streamed: string[],
    overrides: { signal?: AbortSignal; onFlush?: () => void } = {}
  ) => ({
    system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
    messages: [
      { role: "user" as const, content: "Pick the lock" },
      { role: "assistant" as const, content: "[resolved this turn] - roll_test: failure" },
    ],
    toolContext: { sessionId: "session-owned" } as ToolContext,
    signal: overrides.signal,
    stream: {
      delta: (chunk: string) => streamed.push(chunk),
      flush: overrides.onFlush ?? (() => {}),
    },
    turn: 3,
  });

  it("streams one tool-disabled call over the record plus the NARRATE prompt", async () => {
    const model = scriptedModel([
      { text: "  The pick slips; the tumblers hold.", finishReason: "length" },
    ]);
    const abort = new AbortController();
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve: model, narrate: model }).narrate!(
      narrateRequest(streamed, { signal: abort.signal })
    );

    // Leading whitespace is trimmed from the first delta; the prose is the narration.
    expect(streamed.join("")).toBe("The pick slips; the tumblers hold.");
    expect(result).toEqual({
      narration: "The pick slips; the tumblers hold.",
      finishReason: "length",
    });
    expect(model.doStreamCalls).toHaveLength(1);
    const call = model.doStreamCalls[0];
    // No tools registered at all on resume: there is nothing to call.
    expect(call.tools ?? []).toEqual([]);
    expect(call.abortSignal).toBe(abort.signal);
    // Two system blocks (stable carries the cache marker), the record, then
    // the NARRATE prompt last, carrying the one message breakpoint.
    expect(call.prompt.map((message) => message.role)).toEqual([
      "system",
      "system",
      "user",
      "assistant",
      "user",
    ]);
    expect(call.prompt[0]).toMatchObject({ content: "STABLE pinned rules" });
    expect(cacheControlOf(call.prompt[0])).toEqual({ type: "ephemeral" });
    expect(call.prompt[1]).toMatchObject({ content: "PER-TURN snapshot" });
    expect(cacheControlOf(call.prompt[1])).toBeUndefined();
    expect(call.prompt.at(-1)).toMatchObject({
      role: "user",
      content: [{ type: "text", text: NARRATE_PROMPT }],
    });
    expect(countCacheBreakpoints(call.prompt)).toBe(2);
  });

  it("makes no provider call when the request is already aborted", async () => {
    const model = scriptedModel([]);
    const abort = new AbortController();
    abort.abort(new Error("player left"));

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).narrate!(
        narrateRequest([], { signal: abort.signal })
      )
    ).rejects.toThrow("player left");
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("rejects on a provider stream error after flushing what streamed", async () => {
    const model = scriptedModel([
      { text: "The pick", error: new Error("Synthetic NARRATE failure") },
    ]);
    const streamed: string[] = [];
    let flushes = 0;

    await expect(
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).narrate!(
        narrateRequest(streamed, { onFlush: () => (flushes += 1) })
      )
    ).rejects.toThrow("Synthetic NARRATE failure");
    expect(streamed.join("")).toBe("The pick");
    expect(flushes).toBeGreaterThan(0);
  });
});

describe("GM-turn prompt-cache usage (#1291 S1)", () => {
  const runTurn = (model: MockLanguageModelV3, wrapInTurn = true) => {
    const run = () =>
      createApiSdkGMTurnPort({ resolve: model, narrate: model }).run({
        system: { stable: "STABLE pinned rules", perTurn: "PER-TURN snapshot" },
        messages: [{ role: "user", content: "Count them" }],
        tools: [echoTool],
        resolveActiveToolNames: () => ["host_echo"],
        toolContext: { sessionId: "session-owned" } as ToolContext,
        stepCap: 4,
        stream: { delta: () => {}, flush: () => {} },
      });
    if (!wrapInTurn) return run();
    const turn = startChatTurnSpan("session-owned", {});
    return turn.runInContext(run).finally(() => endChatTurnSpan(turn.span, "ok"));
  };
  const call = (id: string) => ({
    id,
    name: "host_echo",
    input: { sessionId: "wrong", value: 1 },
  });
  const cacheAttrs = (span: { attributes: Record<string, unknown> }) => ({
    read: span.attributes["gm.cache_read_tokens"],
    write: span.attributes["gm.cache_write_tokens"],
    input: span.attributes["gm.input_tokens"],
  });

  let warn: MockInstance<typeof console.warn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
  });

  const cacheWarnings = () =>
    warn.mock.calls.filter((args) => String(args[0]).includes("prompt cache never hit"));

  it("records cache read/write/input tokens on each step span, NARRATE, and the turn", async () => {
    const model = scriptedModel([
      {
        call: call("call-1"),
        inputTokens: { total: 200, noCache: 50, cacheRead: 0, cacheWrite: 150 },
      },
      // Write count only in Anthropic's provider metadata: read from there.
      {
        inputTokens: { total: 220, noCache: 20, cacheRead: 160 },
        providerMetadata: { anthropic: { cacheCreationInputTokens: 40 } },
      },
      {
        text: "The counters settle.",
        inputTokens: { total: 230, noCache: 10, cacheRead: 220, cacheWrite: 0 },
      },
    ]);

    await runTurn(model);

    const spans = spanExporter.getFinishedSpans();
    const steps = spans.filter((span) => span.name === "frame:model_step");
    expect(steps.map(cacheAttrs)).toEqual([
      { read: 0, write: 150, input: 200 },
      { read: 160, write: 40, input: 220 },
    ]);
    const narrate = spans.find((span) => span.name === "frame:narrate");
    expect(cacheAttrs(narrate!)).toEqual({ read: 220, write: 0, input: 230 });
    // The chat:turn span carries the turn totals the latency report reads.
    const turn = spans.find((span) => span.name === "chat:turn");
    expect(cacheAttrs(turn!)).toEqual({ read: 380, write: 190, input: 650 });
    expect(cacheWarnings()).toHaveLength(0);
  });

  it("warns exactly once when consecutive RESOLVE steps read nothing from cache", async () => {
    const zero = { total: 300, noCache: 300, cacheRead: 0, cacheWrite: 0 };
    const model = scriptedModel([
      { call: call("call-1"), inputTokens: zero },
      { call: call("call-2"), inputTokens: zero },
      { inputTokens: zero },
      { text: "The counters settle.", inputTokens: zero },
    ]);

    await runTurn(model);

    const warnings = cacheWarnings();
    expect(warnings).toHaveLength(1);
    expect(String(warnings[0][0])).toMatch(/^\[gm-turn\] prompt cache never hit/);
    expect(String(warnings[0][0])).toContain(model.modelId);
    expect(String(warnings[0][0])).toContain("steps 0 and 1");
  });

  it("does not warn when a zero-read step is followed by a cache hit", async () => {
    const model = scriptedModel([
      { call: call("call-1"), inputTokens: { total: 200, cacheRead: 0, cacheWrite: 200 } },
      { call: call("call-2"), inputTokens: { total: 220, cacheRead: 200, cacheWrite: 20 } },
      { inputTokens: { total: 240, cacheRead: 0, cacheWrite: 0 } },
      { text: "The counters settle." },
    ]);

    await runTurn(model);

    expect(cacheWarnings()).toHaveLength(0);
  });

  it("records nothing and warns zero times for a provider with no cache fields", async () => {
    const noCache = { total: 300, noCache: 300 };
    const model = scriptedModel([
      { call: call("call-1"), inputTokens: noCache },
      { call: call("call-2"), inputTokens: noCache },
      { inputTokens: noCache },
      { text: "The counters settle.", inputTokens: noCache },
    ]);

    await runTurn(model);

    expect(cacheWarnings()).toHaveLength(0);
    for (const span of spanExporter.getFinishedSpans()) {
      expect(cacheAttrs(span)).toEqual({ read: undefined, write: undefined, input: undefined });
    }
  });

  it("records NARRATE cache usage on the standalone narrate call", async () => {
    const model = scriptedModel([
      { text: "The door swings inward.", inputTokens: { total: 90, cacheRead: 80, cacheWrite: 0 } },
    ]);

    await createApiSdkGMTurnPort({ resolve: model, narrate: model }).narrate?.({
      system: { stable: "STABLE pinned rules", perTurn: "" },
      messages: [{ role: "user", content: "Open the door" }],
      toolContext: { sessionId: "session-owned" } as ToolContext,
      stream: { delta: () => {}, flush: () => {} },
    });

    const narrate = spanExporter.getFinishedSpans().find((span) => span.name === "frame:narrate");
    expect(cacheAttrs(narrate!)).toEqual({ read: 80, write: 0, input: 90 });
  });
});
