/** BOOKKEEP on the API SDK turn port (#863 latency, part 3). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../../lib/guarded-tool-dispatch";
import { createApiSdkGMTurnPort } from "../api-sdk-turn";
import { BOOKKEEPING_TOOLS, buildBookkeepPrompt, isBookkeepingTool } from "../bookkeep";
import type { HostGMTurnRequest } from "../host-turn";

const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

beforeEach(() => {
  spanExporter.reset();
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
  vi.stubEnv("MYTHX_TRACE_CONTENT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

interface ScriptStep {
  text?: string;
  call?: { id: string; name: string; input: Record<string, unknown> };
  /** Thrown from the provider call itself. */
  throws?: Error;
  /** Run as the provider call starts, before it streams. */
  before?: () => void;
}

/** Every model call, in order, across both models, tagged by model. */
let timeline: string[] = [];

function scriptedModel(label: string, script: ScriptStep[]): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[index++];
      if (!next) throw new Error(`Unexpected extra ${label} step`);
      timeline.push(`${label}:${index - 1}`);
      next.before?.();
      if (next.throws) throw next.throws;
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
    return { doubled: parsed.value * 2 };
  },
};

const suggestActionsTool: DispatchableSharedTool = {
  name: "suggest_actions",
  description: "Offer next actions",
  inputSchema: z.object({ sessionId: z.string(), labels: z.array(z.string()) }),
  async handler(input) {
    const parsed = input as { labels: string[] };
    return {
      actions: parsed.labels.map((label) => ({
        id: `action:${label}`,
        label,
        kind: "custom",
        disabled: false,
      })),
    };
  },
};

const suggest: ScriptStep = {
  call: {
    id: "bk-1",
    name: "suggest_actions",
    input: { sessionId: "model-made", labels: ["Descend"] },
  },
};

const BOOKKEEP = {
  toolNames: BOOKKEEPING_TOOLS,
  prompt: buildBookkeepPrompt({ positionEffect: true }),
};

function request(stream: string[], overrides: Partial<HostGMTurnRequest> = {}): HostGMTurnRequest {
  return {
    system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
    messages: [{ role: "user", content: "Look down the stair" }],
    tools: [echoTool, suggestActionsTool],
    resolveActiveToolNames: () => ["host_echo"],
    toolContext: { sessionId: "session-owned" } as ToolContext,
    stepCap: 4,
    stream: {
      delta: (chunk) => {
        stream.push(chunk);
        timeline.push(`delta:${chunk}`);
      },
      flush: () => {},
    },
    bookkeep: BOOKKEEP,
    ...overrides,
  };
}

function toolNamesOf(model: MockLanguageModelV3, call: number): string[] {
  return model.doStreamCalls[call]?.tools?.map((tool) => tool.name) ?? [];
}

beforeEach(() => {
  timeline = [];
});

describe("BOOKKEEP on the API SDK port", () => {
  it("names the four bookkeeping tools", () => {
    expect([...BOOKKEEPING_TOOLS]).toEqual([
      "suggest_actions",
      "update_pacing_state",
      "add_note",
      "advance_time",
    ]);
    expect(isBookkeepingTool("advance_time")).toBe(true);
    expect(isBookkeepingTool("roll_test")).toBe(false);
  });

  it("runs after the last narration delta, offers only bookkeeping tools, and returns its steps", async () => {
    const resolve = scriptedModel("resolve", [
      { call: { id: "r-1", name: "host_echo", input: { sessionId: "x", value: 2 } } },
      {},
    ]);
    const narrate = scriptedModel("narrate", [
      { text: "The stair drops away." },
      suggest,
      { text: "Bookkeeping chatter." },
    ]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(request(streamed));

    expect(timeline).toEqual([
      "resolve:0",
      "resolve:1",
      "narrate:0",
      "delta:The stair drops away.",
      "narrate:1",
      "narrate:2",
    ]);
    // BOOKKEEP's text never reaches the player or the narration.
    expect(streamed.join("")).toBe("The stair drops away.");
    expect(result.narration).toBe("The stair drops away.");
    // RESOLVE's steps stay RESOLVE's; BOOKKEEP's come back on their own.
    expect(result.steps).toHaveLength(2);
    expect(result.toolsUsed).toEqual(["host_echo"]);
    expect(result.bookkeeping?.[0].toolResults[0]).toMatchObject({
      toolName: "suggest_actions",
      output: { actions: [{ label: "Descend" }] },
    });
    // Only the bookkeeping tools are offered, on the narrate model, and the
    // call reads the narration back as the GM's own reply.
    expect(toolNamesOf(narrate, 1)).toEqual(["suggest_actions"]);
    const prompt = narrate.doStreamCalls[1].prompt;
    expect(prompt.at(-2)).toMatchObject({
      role: "assistant",
      content: [{ type: "text", text: "The stair drops away." }],
    });
    expect(prompt.at(-1)).toMatchObject({
      role: "user",
      content: [{ type: "text", text: expect.stringContaining("Record the turn:") }],
    });
    // The RESOLVE transcript is in front of it too.
    expect(prompt.some((message) => message.role === "tool")).toBe(true);
    expect(resolve.doStreamCalls).toHaveLength(2);

    const [span] = spanExporter.getFinishedSpans().filter((s) => s.name === "frame:bookkeep");
    expect(span?.attributes["frame.phase"]).toBe("BOOKKEEP");
    expect(span?.attributes["step.tool_names"]).toBe("suggest_actions");
  });

  it("stops after two steps", async () => {
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", [
      { text: "Quiet." },
      suggest,
      { ...suggest, call: { ...suggest.call!, id: "bk-2" } },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(request([]));

    expect(narrate.doStreamCalls).toHaveLength(3);
    expect(result.bookkeeping).toHaveLength(2);
  });

  it("never fails the turn when BOOKKEEP throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", [
      { text: "The lamp gutters." },
      { throws: new Error("Synthetic BOOKKEEP failure") },
    ]);
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(request(streamed));

    expect(result.narration).toBe("The lamp gutters.");
    expect(streamed.join("")).toBe("The lamp gutters.");
    expect(result.bookkeeping).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("BOOKKEEP failed for session session-owned"),
      expect.any(Error)
    );
  });

  it("never fails the turn when the request aborts during BOOKKEEP", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const abort = new AbortController();
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", [
      { text: "The lamp gutters." },
      { ...suggest, before: () => abort.abort() },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(
      request([], { signal: abort.signal })
    );

    expect(result.narration).toBe("The lamp gutters.");
    expect(result.bookkeeping).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("BOOKKEEP aborted for session session-owned"),
      expect.anything()
    );
  });

  it("skips BOOKKEEP on a turn paused at DECIDE", async () => {
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", []);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(
      request([], { pauseAfterResolve: () => true })
    );

    expect(result.paused).toBe(true);
    expect(result.bookkeeping).toBeUndefined();
    expect(narrate.doStreamCalls).toHaveLength(0);
  });

  it("makes no BOOKKEEP call when the request asks for none", async () => {
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", [{ text: "Quiet." }]);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(
      request([], { bookkeep: undefined })
    );

    expect(narrate.doStreamCalls).toHaveLength(1);
    expect(result.bookkeeping).toBeUndefined();
  });

  it("keeps the steps that ran when a later BOOKKEEP step fails (#1187)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resolve = scriptedModel("resolve", [{}]);
    const narrate = scriptedModel("narrate", [
      { text: "The lamp gutters." },
      suggest,
      { throws: new Error("Synthetic BOOKKEEP step-2 failure") },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(request([]));

    expect(narrate.doStreamCalls).toHaveLength(3);
    expect(result.narration).toBe("The lamp gutters.");
    // Step 1's suggest_actions already ran: its result survives the failure.
    expect(result.bookkeeping).toHaveLength(1);
    expect(result.bookkeeping?.[0].toolResults[0]).toMatchObject({
      toolCallId: "bk-1",
      toolName: "suggest_actions",
      output: { actions: [{ label: "Descend" }] },
    });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("BOOKKEEP failed for session session-owned"),
      expect.any(Error)
    );
    const [span] = spanExporter.getFinishedSpans().filter((s) => s.name === "frame:bookkeep");
    expect(span?.attributes["step.tool_names"]).toBe("suggest_actions");
  });

  it("runs alone for a resumed turn, over the record and the narration, and reports a failure", async () => {
    const resolve = scriptedModel("resolve", []);
    const narrate = scriptedModel("narrate", [suggest, {}]);
    const port = createApiSdkGMTurnPort({ resolve, narrate });
    const bookkeepRequest = {
      system: { stable: "Fixture system prompt", perTurn: "" },
      messages: [
        { role: "user" as const, content: "Pick the lock" },
        { role: "assistant" as const, content: "[resolved this turn] roll_test: failure" },
      ],
      narration: "The pick slips.",
      tools: [echoTool, suggestActionsTool],
      bookkeep: BOOKKEEP,
      toolContext: { sessionId: "session-owned" } as ToolContext,
    };

    const { steps } = await port.bookkeep!(bookkeepRequest);

    expect(steps[0].toolResults[0]).toMatchObject({ toolName: "suggest_actions" });
    expect(toolNamesOf(narrate, 0)).toEqual(["suggest_actions"]);
    expect(JSON.stringify(narrate.doStreamCalls[0].prompt)).toContain("The pick slips.");

    const failing = createApiSdkGMTurnPort({
      resolve,
      narrate: scriptedModel("narrate", [{ throws: new Error("Synthetic BOOKKEEP failure") }]),
    });
    const failed = await failing.bookkeep!(bookkeepRequest);
    expect(failed.steps).toEqual([]);
    expect(failed.error).toBeInstanceOf(Error);
    expect((failed.error as Error).message).toContain("Synthetic BOOKKEEP failure");

    // A failure after step 1 still returns step 1, which ran (#1187).
    const partial = await createApiSdkGMTurnPort({
      resolve,
      narrate: scriptedModel("narrate", [
        suggest,
        { throws: new Error("Synthetic BOOKKEEP step-2 failure") },
      ]),
    }).bookkeep!(bookkeepRequest);
    expect(partial.error).toBeInstanceOf(Error);
    expect(partial.steps).toHaveLength(1);
    expect(partial.steps[0].toolResults[0]).toMatchObject({ toolName: "suggest_actions" });
  });

  it("dispatches a resumed turn's BOOKKEEP tools through the host executeTool (#1187)", async () => {
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const { steps, error } = await createApiSdkGMTurnPort({
      resolve: scriptedModel("resolve", []),
      narrate: scriptedModel("narrate", [suggest, {}]),
    }).bookkeep!({
      system: { stable: "Fixture system prompt", perTurn: "" },
      messages: [{ role: "user", content: "Pick the lock" }],
      narration: "The pick slips.",
      tools: [echoTool, suggestActionsTool],
      bookkeep: BOOKKEEP,
      toolContext: { sessionId: "session-owned" } as ToolContext,
      executeTool,
    });

    expect(error).toBeUndefined();
    expect(executeTool).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        toolCallId: "bk-1",
        tool: suggestActionsTool,
        input: { sessionId: "session-owned", labels: ["Descend"] },
      })
    );
    expect(steps[0].toolResults[0]).toMatchObject({ toolName: "suggest_actions" });
  });
});
