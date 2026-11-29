/** RESOLVE can hold a tool call unexecuted and pause there (#577 S4, stakes confirm). */

import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import type { DispatchableSharedTool } from "../../../lib/guarded-tool-dispatch";
import { createApiSdkGMTurnPort } from "../api-sdk-turn";
import type { HostGMHoldCandidate, HostGMTurnRequest } from "../host-turn";

beforeEach(() => {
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

interface ScriptStep {
  text?: string;
  calls?: ScriptCall[];
}

/** A fake model that plays one scripted step per provider call, then throws. */
function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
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

const rollHandler = vi.fn(async (input: unknown) => ({ rolled: input, total: 3 }));
const rollTestTool: DispatchableSharedTool = {
  name: "roll_test",
  description: "Fixture roll",
  inputSchema: z.object({ characterId: z.string(), position: z.string() }),
  handler: rollHandler,
};

const echoHandler = vi.fn(async (input: unknown) => ({ echoed: input }));
const echoTool: DispatchableSharedTool = {
  name: "host_echo",
  description: "Echo a fixture value",
  inputSchema: z.object({ value: z.number() }),
  handler: echoHandler,
};

const ROLL_INPUT = { characterId: "rook", position: "desperate" };

function baseRequest(overrides: Partial<HostGMTurnRequest>): HostGMTurnRequest {
  return {
    system: { stable: "Fixture system prompt", perTurn: "Fixture per-turn state" },
    messages: [{ role: "user", content: "I leap the gap" }],
    tools: [rollTestTool, echoTool],
    resolveActiveToolNames: () => ["roll_test", "host_echo"],
    toolContext: { sessionId: "session-owned" } as ToolContext,
    stepCap: 4,
    stream: { delta: () => {}, flush: () => {} },
    bookkeep: { toolNames: ["host_echo"], prompt: "Record the turn." },
    ...overrides,
  };
}

beforeEach(() => {
  rollHandler.mockClear();
  echoHandler.mockClear();
});

describe("holdToolCall", () => {
  it("holds roll_test unexecuted, stops RESOLVE after that step, and skips NARRATE and BOOKKEEP", async () => {
    // A second RESOLVE step, NARRATE and BOOKKEEP would each be one more
    // provider call; the script has none, so any of them would throw.
    const resolve = scriptedModel([
      { calls: [{ id: "call-roll", name: "roll_test", input: ROLL_INPUT }] },
    ]);
    const narrate = scriptedModel([]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const holdToolCall = vi.fn((call: HostGMHoldCandidate) => call.toolName === "roll_test");
    const streamed: string[] = [];

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(
      baseRequest({
        executeTool,
        holdToolCall,
        stream: { delta: (chunk) => streamed.push(chunk), flush: () => {} },
      })
    );

    expect(executeTool).not.toHaveBeenCalled();
    expect(rollHandler).not.toHaveBeenCalled();
    expect(holdToolCall).toHaveBeenCalledExactlyOnceWith({
      toolName: "roll_test",
      input: ROLL_INPUT,
      priorToolNames: [],
    });
    expect(resolve.doStreamCalls).toHaveLength(1);
    expect(narrate.doStreamCalls).toHaveLength(0);
    expect(streamed).toEqual([]);

    expect(result.paused).toBe(true);
    expect(result.narration).toBe("");
    expect(result.bookkeeping).toBeUndefined();
    expect(result.held).toEqual({
      toolCallId: "call-roll",
      toolName: "roll_test",
      input: ROLL_INPUT,
    });
    expect(result.steps).toHaveLength(1);
    expect(result.steps[0].toolResults).toEqual([
      expect.objectContaining({
        toolCallId: "call-roll",
        toolName: "roll_test",
        output: { held: true },
      }),
    ]);
  });

  it("passes the tools already executed this turn as priorToolNames", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "call-echo", name: "host_echo", input: { value: 2 } }] },
      { calls: [{ id: "call-roll", name: "roll_test", input: ROLL_INPUT }] },
    ]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const candidates: HostGMHoldCandidate[] = [];
    const holdToolCall = (call: HostGMHoldCandidate): boolean => {
      candidates.push(call);
      return call.toolName === "roll_test";
    };

    const result = await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([]) }).run(
      baseRequest({ executeTool, holdToolCall })
    );

    expect(candidates.map((call) => call.priorToolNames)).toEqual([[], ["host_echo"]]);
    expect(executeTool).toHaveBeenCalledOnce();
    expect(executeTool.mock.calls[0][0].tool.name).toBe("host_echo");
    expect(echoHandler).toHaveBeenCalledOnce();
    expect(rollHandler).not.toHaveBeenCalled();
    expect(result.paused).toBe(true);
    expect(result.held?.toolCallId).toBe("call-roll");
    expect(result.steps).toHaveLength(2);
  });

  it("counts only the first held call; later calls in the step are asked but never execute", async () => {
    const resolve = scriptedModel([
      {
        calls: [
          { id: "call-roll", name: "roll_test", input: ROLL_INPUT },
          { id: "call-echo", name: "host_echo", input: { value: 7 } },
          { id: "call-roll-2", name: "roll_test", input: { characterId: "b", position: "risky" } },
        ],
      },
    ]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const holdToolCall = vi.fn((call: HostGMHoldCandidate) => call.toolName === "roll_test");

    const result = await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([]) }).run(
      baseRequest({ executeTool, holdToolCall })
    );

    expect(holdToolCall).toHaveBeenCalledTimes(3);
    expect(executeTool).not.toHaveBeenCalled();
    expect(echoHandler).not.toHaveBeenCalled();
    expect(rollHandler).not.toHaveBeenCalled();
    expect(result.held).toEqual({
      toolCallId: "call-roll",
      toolName: "roll_test",
      input: ROLL_INPUT,
    });
    expect(result.steps[0].toolResults.map((r) => r.output)).toEqual([
      { held: true },
      { held: true },
      { held: true },
    ]);
  });

  it("holds without a host executor, never dispatching the tool", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "call-roll", name: "roll_test", input: ROLL_INPUT }] },
    ]);

    const result = await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([]) }).run(
      baseRequest({ holdToolCall: () => true })
    );

    expect(rollHandler).not.toHaveBeenCalled();
    expect(result.paused).toBe(true);
    expect(result.held?.toolName).toBe("roll_test");
  });

  it("does not hold a call its gate refuses: it runs, and the corrected retry is held", async () => {
    // The skill gate attack has: refused until the context admits a skill.
    const loadedSkills = new Set<string>();
    const gatedHandler = vi.fn(async () => ({ hit: true }));
    const gatedTool: DispatchableSharedTool = {
      name: "attack",
      description: "Fixture gated roll",
      inputSchema: z.object({ attackerId: z.string() }),
      handler: gatedHandler,
      gate: (_input, ctx) =>
        ctx.loadedSkills?.has("combat-runner")
          ? { allow: true }
          : { allow: false, reason: "Load the combat-runner skill first." },
    };
    const loadTool: DispatchableSharedTool = {
      name: "load_skill",
      description: "Fixture skill load",
      inputSchema: z.object({ name: z.string() }),
      handler: async (input) => {
        loadedSkills.add((input as { name: string }).name);
        return { loaded: true };
      },
    };
    const resolve = scriptedModel([
      { calls: [{ id: "call-a1", name: "attack", input: { attackerId: "rook" } }] },
      { calls: [{ id: "call-load", name: "load_skill", input: { name: "combat-runner" } }] },
      { calls: [{ id: "call-a2", name: "attack", input: { attackerId: "rook" } }] },
    ]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const candidates: HostGMHoldCandidate[] = [];
    const holdToolCall = (call: HostGMHoldCandidate): boolean => {
      candidates.push(call);
      return call.toolName === "attack";
    };

    const result = await createApiSdkGMTurnPort({ resolve, narrate: scriptedModel([]) }).run(
      baseRequest({
        tools: [gatedTool, loadTool],
        resolveActiveToolNames: () => ["attack", "load_skill"],
        toolContext: { sessionId: "session-owned", loadedSkills } as ToolContext,
        executeTool,
        holdToolCall,
      })
    );

    // The refused attack ran (and was denied); the retry was held unexecuted.
    expect(executeTool.mock.calls.map(([call]) => call.toolCallId)).toEqual([
      "call-a1",
      "call-load",
    ]);
    expect(gatedHandler).not.toHaveBeenCalled();
    expect(result.steps[0].toolResults[0].output).toEqual({
      status: "denied",
      reason: "Load the combat-runner skill first.",
    });
    // The denied attack changed nothing, so it is no prior tool.
    expect(candidates.at(-1)?.priorToolNames).toEqual(["load_skill"]);
    expect(result.paused).toBe(true);
    expect(result.held?.toolCallId).toBe("call-a2");
  });

  it("runs the turn unchanged when holdToolCall returns false", async () => {
    const resolve = scriptedModel([
      { calls: [{ id: "call-roll", name: "roll_test", input: ROLL_INPUT }] },
      { text: "Working-out." },
    ]);
    const narrate = scriptedModel([{ text: "You clear the gap by a hand's width." }, { text: "" }]);
    const executeTool = vi.fn<NonNullable<HostGMTurnRequest["executeTool"]>>((call) =>
      call.execute()
    );
    const holdToolCall = vi.fn(() => false);

    const result = await createApiSdkGMTurnPort({ resolve, narrate }).run(
      baseRequest({ executeTool, holdToolCall })
    );

    expect(holdToolCall).toHaveBeenCalledOnce();
    expect(executeTool).toHaveBeenCalledOnce();
    expect(rollHandler).toHaveBeenCalledOnce();
    expect(result.paused).toBeUndefined();
    expect(result.held).toBeUndefined();
    expect(result.narration).toBe("You clear the gap by a hand's width.");
    expect(result.bookkeeping).toEqual([expect.objectContaining({ toolCalls: [] })]);
    expect(result.steps[0].toolResults).toEqual([
      expect.objectContaining({ toolName: "roll_test", output: { rolled: ROLL_INPUT, total: 3 } }),
    ]);
  });
});
