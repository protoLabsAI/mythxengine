/** A repeated identical read-only call in one RESOLVE reuses the earlier result (#1291 E2). */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../../lib/guarded-tool-dispatch";
import { createApiSdkGMTurnPort, repeatCallNote, REPEAT_SAFE_TOOLS } from "../api-sdk-turn";
import type { HostGMTurnRequest } from "../host-turn";

const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

beforeEach(() => {
  spanExporter.reset();
  // getTelemetryConfig reads these at call time; keep the AI SDK's telemetry off.
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

interface ScriptCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

/** A fake model that plays one scripted step per provider call, then throws. */
function scriptedModel(script: { text?: string; calls?: ScriptCall[] }[]): MockLanguageModelV3 {
  let index = 0;
  return new MockLanguageModelV3({
    doStream: async () => {
      const next = script[index++];
      if (!next) throw new Error("Unexpected extra model step");
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if (next.text) {
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: next.text },
          { type: "text-end", id: "text" }
        );
      }
      for (const call of next.calls ?? []) {
        parts.push({
          type: "tool-call",
          toolCallId: call.id,
          toolName: call.name,
          input: JSON.stringify(call.input),
        });
      }
      const calledTools = (next.calls ?? []).length > 0;
      parts.push({
        type: "finish",
        finishReason: {
          unified: calledTools ? "tool-calls" : "stop",
          raw: calledTools ? "tool_calls" : "stop",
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

const characterHandler = vi.fn(async (input: unknown) => ({ character: input, hp: 7 }));
const getCharacterTool: DispatchableSharedTool = {
  name: "get_character",
  description: "Fixture character lookup",
  inputSchema: z.object({ characterId: z.string(), detail: z.string().optional() }),
  handler: characterHandler,
};

let rollTotal = 0;
const rollHandler = vi.fn(async (input: unknown) => ({ rolled: input, total: ++rollTotal }));
const rollTestTool: DispatchableSharedTool = {
  name: "roll_test",
  description: "Fixture roll",
  inputSchema: z.object({ characterId: z.string(), position: z.string() }),
  handler: rollHandler,
};

function request(overrides: Partial<HostGMTurnRequest> = {}): HostGMTurnRequest {
  return {
    system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
    messages: [{ role: "user", content: "I check on Rook" }],
    tools: [getCharacterTool, rollTestTool],
    resolveActiveToolNames: () => ["get_character", "roll_test"],
    toolContext: { sessionId: "session-owned" } as ToolContext,
    stepCap: 6,
    stream: { delta: () => {}, flush: () => {} },
    ...overrides,
  };
}

function toolOutputs(
  result: Awaited<ReturnType<ReturnType<typeof createApiSdkGMTurnPort>["run"]>>
) {
  return result.steps.flatMap((step) => step.toolResults.map((r) => r.output));
}

beforeEach(() => {
  characterHandler.mockClear();
  rollHandler.mockClear();
  rollTotal = 0;
});

describe("repeated identical tool calls in one RESOLVE", () => {
  it("runs an identical get_character once and returns the first result with a note", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "c1", name: "get_character", input: { characterId: "rook" } }] },
      { calls: [{ id: "c2", name: "get_character", input: { characterId: "rook" } }] },
      { text: "Done." },
    ]);
    const narrate = scriptedModel([{ text: "Rook steadies." }]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(request({ executeTool }));

    expect(characterHandler).toHaveBeenCalledOnce();
    expect(executeTool).toHaveBeenCalledOnce();
    const first = { character: { characterId: "rook" }, hp: 7 };
    expect(toolOutputs(result)).toEqual([first, { note: repeatCallNote(1), result: first }]);
    expect(repeatCallNote(1)).toBe("Same call as step 1; result unchanged.");

    const toolSpans = spanExporter.getFinishedSpans().filter((span) => span.name === "frame:tool");
    expect(toolSpans.map((span) => span.attributes["gm.repeat_call"])).toEqual([undefined, true]);
  });

  it("treats inputs with the same keys in a different order as identical", async () => {
    const resolve = scriptedModel([
      {
        calls: [
          { id: "c1", name: "get_character", input: { characterId: "rook", detail: "full" } },
        ],
      },
      {
        calls: [
          { id: "c2", name: "get_character", input: { detail: "full", characterId: "rook" } },
        ],
      },
      { text: "Done." },
    ]);
    await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([{ text: "." }]) }).run(
      request()
    );
    expect(characterHandler).toHaveBeenCalledOnce();
  });

  it("runs every identical roll_test", async () => {
    const input = { characterId: "rook", position: "risky" };
    const resolve = scriptedModel([
      { calls: [{ id: "r1", name: "roll_test", input }] },
      { calls: [{ id: "r2", name: "roll_test", input }] },
      { text: "Done." },
    ]);

    const result = await createApiSdkGMTurnPort({
      resolve,
      narrate: scriptedModel([{ text: "." }]),
    }).run(request());

    expect(rollHandler).toHaveBeenCalledTimes(2);
    expect(toolOutputs(result)).toEqual([
      { rolled: input, total: 1 },
      { rolled: input, total: 2 },
    ]);
    expect(REPEAT_SAFE_TOOLS.has("roll_test")).toBe(false);
    const toolSpans = spanExporter.getFinishedSpans().filter((span) => span.name === "frame:tool");
    expect(toolSpans.every((span) => span.attributes["gm.repeat_call"] === undefined)).toBe(true);
  });

  it("runs the same tool twice when the args differ", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "c1", name: "get_character", input: { characterId: "rook" } }] },
      { calls: [{ id: "c2", name: "get_character", input: { characterId: "mara" } }] },
      { text: "Done." },
    ]);

    const result = await createApiSdkGMTurnPort({
      resolve,
      narrate: scriptedModel([{ text: "." }]),
    }).run(request());

    expect(characterHandler).toHaveBeenCalledTimes(2);
    expect(toolOutputs(result)).toEqual([
      { character: { characterId: "rook" }, hp: 7 },
      { character: { characterId: "mara" }, hp: 7 },
    ]);
  });

  it("runs the lookup again after a state-changing call in between", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "c1", name: "get_character", input: { characterId: "rook" } }] },
      {
        calls: [{ id: "r1", name: "roll_test", input: { characterId: "rook", position: "risky" } }],
      },
      { calls: [{ id: "c2", name: "get_character", input: { characterId: "rook" } }] },
      { text: "Done." },
    ]);

    await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([{ text: "." }]) }).run(
      request()
    );

    expect(characterHandler).toHaveBeenCalledTimes(2);
  });

  describe("a state-changing call in the same step as the lookup", () => {
    // roll_test lowers Rook's hp after a delay; get_character reads it.
    let hp = 7;
    beforeEach(() => {
      hp = 7;
      characterHandler.mockImplementation(async (input: unknown) => ({ character: input, hp }));
      rollHandler.mockImplementation(async (input: unknown) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        hp -= 2;
        return { rolled: input, total: ++rollTotal };
      });
    });
    afterEach(() => {
      characterHandler.mockImplementation(async (input: unknown) => ({ character: input, hp: 7 }));
      rollHandler.mockImplementation(async (input: unknown) => ({
        rolled: input,
        total: ++rollTotal,
      }));
    });

    const roll = { id: "r1", name: "roll_test", input: { characterId: "rook", position: "risky" } };
    const look = (id: string) => ({ id, name: "get_character", input: { characterId: "rook" } });

    it.each([
      ["roll first", [roll, look("c1")]],
      ["lookup first", [look("c1"), roll]],
    ])("does not remember a lookup that ran alongside it (%s)", async (_order, calls) => {
      const resolve = scriptedModel([{ calls }, { calls: [look("c2")] }, { text: "Done." }]);

      const result = await createApiSdkGMTurnPort({
        resolve,
        narrate: scriptedModel([{ text: "." }]),
      }).run(request());

      expect(characterHandler).toHaveBeenCalledTimes(2);
      expect(toolOutputs(result).at(-1)).toEqual({ character: { characterId: "rook" }, hp: 5 });
      const toolSpans = spanExporter
        .getFinishedSpans()
        .filter((span) => span.name === "frame:tool");
      expect(toolSpans.every((span) => span.attributes["gm.repeat_call"] === undefined)).toBe(
        true
      );
    });

    it.each([
      ["roll first", [roll, look("c2")]],
      ["lookup first", [look("c2"), roll]],
    ])("does not reuse an earlier lookup (%s)", async (_order, calls) => {
      const resolve = scriptedModel([
        { calls: [look("c1")] },
        { calls },
        { calls: [look("c3")] },
        { text: "Done." },
      ]);

      const result = await createApiSdkGMTurnPort({
        resolve,
        narrate: scriptedModel([{ text: "." }]),
      }).run(request());

      expect(characterHandler).toHaveBeenCalledTimes(3);
      expect(toolOutputs(result).at(-1)).toEqual({ character: { characterId: "rook" }, hp: 5 });
    });
  });

  it("does not reuse an earlier call whose handler failed (a denial)", async () => {
    characterHandler.mockRejectedValueOnce(new Error("db busy"));
    const resolve = scriptedModel([
      { calls: [{ id: "c1", name: "get_character", input: { characterId: "rook" } }] },
      { calls: [{ id: "c2", name: "get_character", input: { characterId: "rook" } }] },
      { text: "Done." },
    ]);

    const result = await createApiSdkGMTurnPort({
      resolve,
      narrate: scriptedModel([{ text: "." }]),
    }).run(request());

    expect(characterHandler).toHaveBeenCalledTimes(2);
    expect(toolOutputs(result).at(-1)).toEqual({ character: { characterId: "rook" }, hp: 7 });
  });
});
