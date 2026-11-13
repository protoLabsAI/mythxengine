import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { context, trace } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";
import {
  MAX_IO_CHARS,
  capSpanContentAttributes,
  endChatTurnSpan,
  endChildSpan,
  setSpanIO,
  setTraceIO,
  startChatTurnSpan,
  startChildSpan,
} from "../telemetry.js";

// Assert against an in-memory exporter. NodeTracerProvider.register()
// also installs the async-hooks context manager, so parenting behaves
// the same way it does under the real instrumentation setup.
const spanExporter = new InMemorySpanExporter();
new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor({ exporter: spanExporter })],
}).register();

beforeEach(() => {
  spanExporter.reset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Open a child span, apply `io` with `apply`, end it, return its attributes. */
function recordedAttributes(
  apply: (span: ReturnType<typeof startChildSpan>) => void
): Record<string, unknown> {
  const span = startChildSpan("io-fixture", {});
  apply(span);
  endChildSpan(span, "ok");
  const finished = spanExporter.getFinishedSpans().find((s) => s.name === "io-fixture");
  if (!finished) throw new Error("fixture span was not exported");
  return finished.attributes;
}

describe("setSpanIO / setTraceIO", () => {
  it("writes observation input/output — objects as JSON, strings verbatim", () => {
    const attributes = recordedAttributes((span) =>
      setSpanIO(span, { input: { player: "Open the ledger", turn: 3 }, output: "It snaps shut." })
    );
    expect(JSON.parse(String(attributes["langfuse.observation.input"]))).toEqual({
      player: "Open the ledger",
      turn: 3,
    });
    expect(attributes["langfuse.observation.output"]).toBe("It snaps shut.");
  });

  it("writes trace input/output under langfuse.trace.*", () => {
    const attributes = recordedAttributes((span) =>
      setTraceIO(span, { input: "Open the ledger", output: { narration: "It snaps shut." } })
    );
    expect(attributes["langfuse.trace.input"]).toBe("Open the ledger");
    expect(JSON.parse(String(attributes["langfuse.trace.output"]))).toEqual({
      narration: "It snaps shut.",
    });
    expect(attributes["langfuse.observation.input"]).toBeUndefined();
    expect(attributes["langfuse.observation.output"]).toBeUndefined();
  });

  it("skips omitted sides instead of writing the string 'undefined'", () => {
    const attributes = recordedAttributes((span) => setSpanIO(span, { output: "only output" }));
    expect(attributes["langfuse.observation.input"]).toBeUndefined();
    expect(attributes["langfuse.observation.output"]).toBe("only output");
  });

  it("caps values at MAX_IO_CHARS with a marker naming the dropped count", () => {
    const oversize = "x".repeat(MAX_IO_CHARS + 2000);
    const attributes = recordedAttributes((span) =>
      setSpanIO(span, { input: oversize, output: { blob: oversize } })
    );

    const input = String(attributes["langfuse.observation.input"]);
    expect(input.startsWith("x".repeat(MAX_IO_CHARS))).toBe(true);
    expect(input).toContain("…[truncated 2000 chars]");

    // The object serializes to JSON first ({"blob":"xxx…"} adds 11 chars),
    // then the same cap applies to the serialized string.
    const output = String(attributes["langfuse.observation.output"]);
    expect(output.length).toBeLessThan(MAX_IO_CHARS + 100);
    expect(output).toContain("…[truncated 2011 chars]");
  });

  it("keeps values at exactly MAX_IO_CHARS untouched", () => {
    const exact = "y".repeat(MAX_IO_CHARS);
    const attributes = recordedAttributes((span) => setSpanIO(span, { input: exact }));
    expect(attributes["langfuse.observation.input"]).toBe(exact);
  });

  it("records a circular value via its string tag instead of throwing", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    const attributes = recordedAttributes((span) => setSpanIO(span, { input: circular }));
    expect(attributes["langfuse.observation.input"]).toBe("[object Object]");
  });

  it("MYTHX_TRACE_CONTENT=false makes both helpers no-ops", () => {
    vi.stubEnv("MYTHX_TRACE_CONTENT", "false");
    const attributes = recordedAttributes((span) => {
      setSpanIO(span, { input: "secret prompt", output: "secret reply" });
      setTraceIO(span, { input: "secret prompt", output: "secret reply" });
    });
    expect(attributes["langfuse.observation.input"]).toBeUndefined();
    expect(attributes["langfuse.observation.output"]).toBeUndefined();
    expect(attributes["langfuse.trace.input"]).toBeUndefined();
    expect(attributes["langfuse.trace.output"]).toBeUndefined();
    // Structure still exports: the span itself was emitted.
    expect(spanExporter.getFinishedSpans().map((s) => s.name)).toContain("io-fixture");
  });

  it("is read at call time, so flipping the switch back re-enables content", () => {
    vi.stubEnv("MYTHX_TRACE_CONTENT", "false");
    const span = startChildSpan("io-toggle", {});
    setSpanIO(span, { input: "suppressed" });
    vi.unstubAllEnvs();
    setSpanIO(span, { output: "recorded" });
    endChildSpan(span, "ok");

    const finished = spanExporter.getFinishedSpans().find((s) => s.name === "io-toggle");
    expect(finished?.attributes["langfuse.observation.input"]).toBeUndefined();
    expect(finished?.attributes["langfuse.observation.output"]).toBe("recorded");
  });
});

describe("capSpanContentAttributes", () => {
  const oversize = "p".repeat(MAX_IO_CHARS + 500);

  it("caps oversized string attributes and leaves everything else alone", () => {
    const attributes: Record<string, unknown> = {
      "ai.prompt.messages": oversize,
      "ai.response.text": "short reply",
      "gen_ai.usage.output_tokens": 42,
      "step.flags": [true, false],
    };
    capSpanContentAttributes(attributes);

    const capped = String(attributes["ai.prompt.messages"]);
    expect(capped.startsWith("p".repeat(MAX_IO_CHARS))).toBe(true);
    expect(capped).toContain("…[truncated 500 chars]");
    expect(attributes["ai.response.text"]).toBe("short reply");
    expect(attributes["gen_ai.usage.output_tokens"]).toBe(42);
    expect(attributes["step.flags"]).toEqual([true, false]);
  });

  it("caps oversized elements inside string-array attributes", () => {
    const attributes: Record<string, unknown> = { "ai.prompt.tools": ["small", oversize] };
    capSpanContentAttributes(attributes);

    const [small, capped] = attributes["ai.prompt.tools"] as string[];
    expect(small).toBe("small");
    expect(capped.startsWith("p".repeat(MAX_IO_CHARS))).toBe(true);
    expect(capped).toContain("…[truncated 500 chars]");
  });

  it("is idempotent: a pre-capped setSpanIO value is not re-truncated", () => {
    // A setSpanIO value runs over MAX_IO_CHARS by the marker's own length;
    // the export-boundary cap must recognize the marker and pass it through.
    const exported = recordedAttributes((span) => setSpanIO(span, { input: oversize }));
    const precapped = String(exported["langfuse.observation.input"]);
    expect(precapped.length).toBeGreaterThan(MAX_IO_CHARS);

    const attributes: Record<string, unknown> = { "langfuse.observation.input": precapped };
    capSpanContentAttributes(attributes);
    expect(attributes["langfuse.observation.input"]).toBe(precapped);
  });
});

describe("startChatTurnSpan root isolation", () => {
  it("is a trace root even when started inside an unrelated active span", () => {
    const ambientTracer = trace.getTracer("test-ambient");
    const ambient = ambientTracer.startSpan("story-page:generate");
    context.with(trace.setSpan(context.active(), ambient), () => {
      const turn = startChatTurnSpan("session-1", {});
      endChatTurnSpan(turn.span, "ok");
    });
    ambient.end();

    const spans = spanExporter.getFinishedSpans();
    const turnSpan = spans.find((s) => s.name === "chat:turn");
    const ambientSpan = spans.find((s) => s.name === "story-page:generate");
    expect(turnSpan).toBeDefined();
    expect(ambientSpan).toBeDefined();
    expect(turnSpan?.parentSpanContext).toBeUndefined();
    expect(turnSpan?.spanContext().traceId).not.toBe(ambientSpan?.spanContext().traceId);
  });

  it("still parents runInContext children under chat:turn", () => {
    const ambientTracer = trace.getTracer("test-ambient");
    const ambient = ambientTracer.startSpan("story-page:generate");
    context.with(trace.setSpan(context.active(), ambient), () => {
      const turn = startChatTurnSpan("session-1", {});
      turn.runInContext(() => {
        const child = startChildSpan("frame:model_step", {});
        endChildSpan(child, "ok");
      });
      endChatTurnSpan(turn.span, "ok");
    });
    ambient.end();

    const spans = spanExporter.getFinishedSpans();
    const turnSpan = spans.find((s) => s.name === "chat:turn");
    const child = spans.find((s) => s.name === "frame:model_step");
    expect(child?.parentSpanContext?.spanId).toBe(turnSpan?.spanContext().spanId);
    expect(child?.spanContext().traceId).toBe(turnSpan?.spanContext().traceId);
  });
});
