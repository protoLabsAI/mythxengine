/**
 * Executor-path child telemetry (#863 phase 0).
 *
 * The api-sdk-turn golden proves the port emits frame:model_step /
 * frame:tool / frame:narration_recovery spans under an active chat:turn
 * context — but it activates that context itself. This file proves the
 * production path does: `runFrameTurn` must run the turn port inside
 * `turnSpan.runInContext(...)`, or the child spans become root traces
 * and `frame.recovery_pass` is never recorded on the turn span.
 *
 * So unlike the sibling executor tests, `@mythxengine/agents` is NOT
 * mocked here: real spans, collected by an in-memory exporter. The model
 * stays synthetic — no provider calls, no credentials.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { SpanStatusCode } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import type { HostGMTurnPort } from "../../gm-turn/host-turn";
import {
  CharacterInventorySchema,
  createEmptyPsychology,
  createEmptySession,
} from "@mythxengine/types";
import { closeSqliteConnections } from "@mythxengine/storage";
import { rmSync } from "node:fs";

const fixture = await vi.hoisted(async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = mkdtempSync(join(tmpdir(), "mythx-frame-telemetry-"));
  return {
    directory,
    dbPath: join(directory, "telemetry.db"),
    model: undefined as unknown,
    publish: vi.fn(),
  };
});

vi.mock("../../../lib/data-paths", () => ({
  DATA_DIR: fixture.directory,
  DB_PATH: fixture.dbPath,
}));
vi.mock("../../../lib/ai-provider", () => ({ getModel: () => fixture.model }));
vi.mock("@mythxengine/agents/system-prompt", () => ({
  buildSystemPromptParts: async () => ({ staticPart: "Fixture GM", dynamicPart: "" }),
}));
vi.mock("../../gm-turn/prompt-inputs", () => ({ buildGMTurnPromptInputs: async () => ({}) }));
vi.mock("../scene-art", () => ({ requestSceneArt: vi.fn() }));
vi.mock("../../eventBus", async (original) => ({
  ...(await original<typeof import("../../eventBus")>()),
  getEventBus: () => ({ publish: fixture.publish }),
}));

// register() also installs the async-hooks context manager, so span
// parentage works the same way it does under the real instrumentation
// setup at apps/web/src/instrumentation.ts.
const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

const { getSessionManager } = await import("../../../lib/sqlite-tool-context");
const { runFrameTurn } = await import("../executor");

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV3["doStream"]>>["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

/** One model step: prose, a tool call, both, or neither (an empty stop). */
interface ScriptStep {
  text?: string;
  call?: { name: string; input: Record<string, unknown> };
}

function scriptedModel(script: ScriptStep[]): MockLanguageModelV3 {
  let step = 0;
  const model = new MockLanguageModelV3({
    doStream: async () => {
      const next = script[step++];
      if (!next) throw new Error("Unexpected extra model step");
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
          toolCallId: `tool-${step}`,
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
  fixture.model = model;
  return model;
}

let sessionId: string;
let counter = 0;
beforeEach(async () => {
  spanExporter.reset();
  fixture.publish.mockClear();
  // "No credentials" (header) must hold even on a shell that exports real
  // Langfuse keys: with credentials the AI SDK emits its own ai.* spans
  // between chat:turn and frame:tool, and the direct-parentage assertions
  // below are about executor context propagation, not SDK nesting (that
  // path is covered in api-sdk-turn.golden.test.ts).
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
  vi.stubEnv("MYTHX_TRACE_CONTENT", "");
  sessionId = `telemetry-${++counter}`;
  const session = createEmptySession(sessionId, "Telemetry fixture");
  session.characters.hero = {
    id: "hero",
    name: "Marlowe",
    archetypeId: "scout",
    abilities: { STR: 0, AGI: 0, WIT: 0, CON: 0 },
    hp: { current: 7, max: 7 },
    skills: [],
    specialAbilities: [],
    equipment: { weapons: [], armor: null, gear: [] },
    inventory: CharacterInventorySchema.parse({ mode: "itemized", gold: 10 }),
    conditions: [],
    flags: [],
    personality: [],
    background: "Fixture scout",
    psychology: createEmptyPsychology(),
  };
  await getSessionManager().create(session);
});
afterEach(() => {
  vi.unstubAllEnvs();
});
afterAll(() => {
  closeSqliteConnections();
  rmSync(fixture.directory, { recursive: true, force: true });
});

function spansByName(name: string) {
  return spanExporter.getFinishedSpans().filter((span) => span.name === name);
}

describe("runFrameTurn child telemetry through the production executor", () => {
  it("parents frame:model_step and frame:tool spans to its chat:turn span", async () => {
    scriptedModel([
      { call: { name: "add_note", input: { sessionId, content: "A lead" } } },
      { text: "The quay falls quiet." },
    ]);

    const frame = await runFrameTurn(sessionId, { text: "Look around" });

    expect(frame.narration).toBe("The quay falls quiet.");
    const [turn] = spansByName("chat:turn");
    expect(turn).toBeDefined();

    const modelSteps = spansByName("frame:model_step");
    expect(
      modelSteps.map((span) => ({
        index: span.attributes["step.index"],
        toolNames: span.attributes["step.tool_names"],
        phase: span.attributes["frame.phase"],
      }))
    ).toEqual([
      { index: 0, toolNames: "add_note", phase: "RESOLVE" },
      { index: 1, toolNames: "(none)", phase: "RESOLVE" },
    ]);
    const toolSpans = spansByName("frame:tool");
    expect(toolSpans.map((span) => span.attributes["tool.name"])).toEqual(["add_note"]);

    for (const child of [...modelSteps, ...toolSpans]) {
      expect(child.parentSpanContext?.spanId).toBe(turn.spanContext().spanId);
    }
    expect(turn.attributes["frame.recovery_pass"]).toBe(false);
  });

  it("records the recovery pass on the chat:turn span when it runs", async () => {
    scriptedModel([
      { call: { name: "add_note", input: { sessionId, content: "A lead" } } },
      // The model stops without prose, so the turn has no narration and
      // the tool-disabled continuation writes it.
      {},
      { text: "The quay falls quiet." },
    ]);

    const frame = await runFrameTurn(sessionId, { text: "Look around" });

    expect(frame.narration).toBe("The quay falls quiet.");
    const [turn] = spansByName("chat:turn");
    expect(turn).toBeDefined();
    expect(turn.attributes["frame.recovery_pass"]).toBe(true);

    const [recovery] = spansByName("frame:narration_recovery");
    expect(recovery).toBeDefined();
    expect(recovery.attributes["frame.phase"]).toBe("NARRATE");
    expect(recovery.parentSpanContext?.spanId).toBe(turn.spanContext().spanId);
  });
});

describe("runFrameTurn OFFER telemetry and player-facing timings (#873 part 2)", () => {
  it("wraps projection and the beat commit in OFFER spans under chat:turn", async () => {
    scriptedModel([
      { call: { name: "add_note", input: { sessionId, content: "A lead" } } },
      { text: "The quay falls quiet." },
    ]);

    await runFrameTurn(sessionId, { text: "Look around" });

    const [turn] = spansByName("chat:turn");
    expect(turn).toBeDefined();
    const [projection] = spansByName("frame:projection");
    const [commit] = spansByName("frame:commit");
    for (const child of [projection, commit]) {
      expect(child).toBeDefined();
      expect(child.attributes["frame.phase"]).toBe("OFFER");
      expect(child.status.code).toBe(SpanStatusCode.OK);
      expect(child.parentSpanContext?.spanId).toBe(turn.spanContext().spanId);
    }
  });

  it("records ms_to_frame and, when prose streamed, ms_to_first_narration", async () => {
    scriptedModel([{ text: "The quay falls quiet." }]);

    await runFrameTurn(sessionId, { text: "Look around" });

    const [turn] = spansByName("chat:turn");
    const msToFrame = turn.attributes["frame.ms_to_frame"];
    const msToFirstNarration = turn.attributes["frame.ms_to_first_narration"];
    expect(typeof msToFrame).toBe("number");
    expect(typeof msToFirstNarration).toBe("number");
    expect(msToFirstNarration as number).toBeGreaterThanOrEqual(0);
    // Words reach the player no later than the frame commits.
    expect(msToFirstNarration as number).toBeLessThanOrEqual(msToFrame as number);
  });

  it("leaves ms_to_first_narration off a turn that never streamed prose", async () => {
    // A tool step, an empty stop, then an empty recovery pass: the turn
    // resolves on fallback narration with no delta ever streamed.
    scriptedModel([
      { call: { name: "add_note", input: { sessionId, content: "A lead" } } },
      {},
      {},
    ]);

    const frame = await runFrameTurn(sessionId, { text: "Look around" });

    expect(frame.narration).toBe("The moment passes in silence.");
    const [turn] = spansByName("chat:turn");
    expect(typeof turn.attributes["frame.ms_to_frame"]).toBe("number");
    expect(turn.attributes["frame.ms_to_first_narration"]).toBeUndefined();
  });

  it("ends the chat:turn span when the port itself throws", async () => {
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run() {
        throw new Error("Synthetic port failure");
      },
    };

    await expect(runFrameTurn(sessionId, { text: "Look" }, { turnPort })).rejects.toThrow(
      "Synthetic port failure"
    );

    // The exporter only sees ENDED spans, so appearing here IS the proof
    // the span closed. Neither OFFER span opened: the throw came first.
    const [turn] = spansByName("chat:turn");
    expect(turn).toBeDefined();
    expect(turn.status.code).toBe(SpanStatusCode.ERROR);
    expect(spansByName("frame:projection")).toHaveLength(0);
    expect(spansByName("frame:commit")).toHaveLength(0);
  });

  it("ends an open projection span when the turn throws past it", async () => {
    // The projection's own failure mode: the session vanishes mid-turn,
    // projectGameFrame returns null, and the executor throws while the
    // frame:projection span is still open.
    const turnPort: HostGMTurnPort = {
      transport: "native",
      async run() {
        await getSessionManager().delete(sessionId);
        return {
          steps: [],
          narration: "Gone.",
          finishReason: "stop",
          outcome: "ok",
          toolsUsed: [],
        };
      },
    };

    await expect(runFrameTurn(sessionId, { text: "Look" }, { turnPort })).rejects.toThrow(
      `Session disappeared during turn: ${sessionId}`
    );

    const [turn] = spansByName("chat:turn");
    const [projection] = spansByName("frame:projection");
    expect(turn.status.code).toBe(SpanStatusCode.ERROR);
    expect(projection).toBeDefined();
    expect(projection.status.code).toBe(SpanStatusCode.ERROR);
    expect(projection.parentSpanContext?.spanId).toBe(turn.spanContext().spanId);
    expect(spansByName("frame:commit")).toHaveLength(0);
  });
});
