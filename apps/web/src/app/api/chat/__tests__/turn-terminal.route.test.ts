/**
 * /api/chat turn closure (#712): every started turn gets exactly one
 * CHAT_TURN_FINISHED and one span close, including on abort.
 *
 * Exercises the real route handler and a real `streamText` against a
 * synthetic MockLanguageModelV3 stream and an owned SQLite fixture —
 * never a live provider. Telemetry (span, bus) is recorded, not sent.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-chat-terminal-"));
  return {
    directory,
    dbPath: join(directory, "fixture.db"),
    model: undefined as unknown,
    publish: vi.fn(),
    endSpan: vi.fn(),
    spanEnd: vi.fn(),
    attributes: vi.fn(),
  };
});

vi.mock("../../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("../../../../lib/ai-provider", () => ({ getModel: () => fixture.model }));
vi.mock("../../../../lib/langfuse", () => ({ getTelemetryConfig: () => ({}) }));
vi.mock("@mythxengine/agents/system-prompt", () => ({
  buildSystemPromptParts: async () => ({ staticPart: "Fixture GM", dynamicPart: "" }),
  detectGamePhase: () => "gameplay",
}));
vi.mock("@mythxengine/agents", () => ({
  startChatTurnSpan: () => ({
    span: {
      setAttributes: fixture.attributes,
      end: fixture.spanEnd,
      spanContext: () => ({ traceId: "fixture-trace" }),
    },
    runInContext: <T>(fn: () => T) => fn(),
  }),
  endChatTurnSpan: fixture.endSpan,
}));
vi.mock("../../../../server/gm-turn/prompt-inputs", () => ({
  buildGMTurnPromptInputs: async () => ({}),
}));
vi.mock("../../../../server/eventBus", async (original) => ({
  ...(await original<typeof import("../../../../server/eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

const { POST } = await import("../route");
const { closeSqliteConnections } = await import("@mythxengine/storage");
const { rmSync } = await import("node:fs");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

type Step =
  | { text: string; finishReason?: "stop" | "length" }
  | { call: { name: string; input: Record<string, unknown> } }
  | { error: Error }
  /** A provider stream that only ends when the request aborts; `before` runs as the step starts. */
  | { hang: true; before?: () => void };

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

function scriptedModel(script: Step[]): MockLanguageModelV3 {
  let index = 0;
  const model = new MockLanguageModelV3({
    doStream: async ({ abortSignal }) => {
      const step = script[index++];
      if (!step) throw new Error("Unexpected extra model step");
      if ("hang" in step) {
        step.before?.();
        return {
          stream: new ReadableStream<StreamPart>({
            start(controller) {
              controller.enqueue({ type: "stream-start", warnings: [] });
              // Like a real provider's fetch: the request's abort errors the body.
              abortSignal?.addEventListener("abort", () => controller.error(abortSignal.reason), {
                once: true,
              });
            },
          }),
        };
      }
      const parts: StreamPart[] = [{ type: "stream-start", warnings: [] }];
      if ("error" in step) {
        parts.push({ type: "error", error: step.error });
      } else if ("text" in step) {
        const reason = step.finishReason ?? "stop";
        parts.push(
          { type: "text-start", id: "text" },
          { type: "text-delta", id: "text", delta: step.text },
          { type: "text-end", id: "text" },
          { type: "finish", finishReason: { unified: reason, raw: reason }, usage }
        );
      } else {
        parts.push(
          {
            type: "tool-call",
            toolCallId: `call-${index}`,
            toolName: step.call.name,
            input: JSON.stringify(step.call.input),
          },
          {
            type: "finish",
            finishReason: { unified: "tool-calls", raw: "tool_calls" },
            usage,
          }
        );
      }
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
  fixture.model = model;
  return model;
}

let counter = 0;
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterAll(() => {
  vi.restoreAllMocks();
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

async function runTurn(signal?: AbortSignal): Promise<string> {
  const response = await POST(
    new Request("http://fixture.invalid/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sessionId: `chat-terminal-${++counter}`,
        messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "Act." }] }],
      }),
      signal,
    })
  );
  expect(response.status).toBe(200);
  return response.text();
}

function events(type: string): Array<{ payload: Record<string, unknown> }> {
  return fixture.publish.mock.calls.map(([, event]) => event).filter((e) => e.type === type);
}

/** Every span close, whichever way it closed. */
function spanCloses(): number {
  return fixture.endSpan.mock.calls.length + fixture.spanEnd.mock.calls.length;
}

function expectSingleClose(outcome: string): Record<string, unknown> {
  expect(events("CHAT_TURN_STARTED")).toHaveLength(1);
  const finished = events("CHAT_TURN_FINISHED");
  expect(finished).toHaveLength(1);
  expect(spanCloses()).toBe(1);
  const turnId = events("CHAT_TURN_STARTED")[0].payload.turnId;
  expect(finished[0].payload).toMatchObject({ turnId, outcome });
  expect(fixture.attributes).toHaveBeenCalledWith(
    expect.objectContaining({ "chat.turn_outcome": outcome })
  );
  return finished[0].payload;
}

describe("/api/chat turn terminal outcome", () => {
  it("closes an abort before the first step", async () => {
    const controller = new AbortController();
    scriptedModel([{ hang: true, before: () => setTimeout(() => controller.abort(), 0) }]);
    await runTurn(controller.signal);
    const payload = expectSingleClose("aborted");
    expect(payload).toMatchObject({ stepCount: 0, toolsUsed: [], rolledBack: false });
    // A cancellation is not a failure: the span ends without error status.
    expect(fixture.spanEnd).toHaveBeenCalledTimes(1);
    expect(fixture.endSpan).not.toHaveBeenCalled();
    // Aborted narration is not handed to the training corpus.
    expect(events("NARRATOR_GENERATED")).toEqual([]);
  });

  it("keeps completed tool evidence when aborted between tools", async () => {
    const controller = new AbortController();
    scriptedModel([
      { call: { name: "roll_dice", input: { expression: "1d6" } } },
      { hang: true, before: () => setTimeout(() => controller.abort(), 0) },
    ]);
    await runTurn(controller.signal);
    const payload = expectSingleClose("aborted");
    expect(payload).toMatchObject({ stepCount: 1, toolsUsed: ["roll_dice"], rolledBack: false });
  });

  it("reports an abort whose reason is a timeout as a deadline", async () => {
    const controller = new AbortController();
    scriptedModel([
      {
        hang: true,
        before: () =>
          setTimeout(() => controller.abort(new DOMException("deadline", "TimeoutError")), 0),
      },
    ]);
    await runTurn(controller.signal);
    expectSingleClose("deadline");
    expect(fixture.endSpan).toHaveBeenCalledTimes(1);
  });

  it("closes a clean finish once as success", async () => {
    scriptedModel([{ text: "The bridge holds." }]);
    await runTurn();
    expect(expectSingleClose("success")).toMatchObject({ finishReason: "stop", stepCount: 1 });
    expect(fixture.endSpan).toHaveBeenCalledWith(expect.anything(), "ok");
  });

  it("reports an output-token cap as token_cap, not success", async () => {
    scriptedModel([{ text: "The bridge ho", finishReason: "length" }]);
    await runTurn();
    expect(expectSingleClose("token_cap")).toMatchObject({ finishReason: "length" });
  });

  it("closes a provider error exactly once", async () => {
    scriptedModel([{ error: new Error("Provider unavailable") }]);
    await runTurn();
    expect(expectSingleClose("error")).toMatchObject({
      errorKind: "provider",
      errorMessage: "Provider unavailable",
    });
  });
});
