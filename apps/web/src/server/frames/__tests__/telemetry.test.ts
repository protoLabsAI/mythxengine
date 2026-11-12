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

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLanguageModelV3 } from "ai/test";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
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
