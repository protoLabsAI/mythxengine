/**
 * decideExport is the whole Langfuse shouldExportSpan policy — opt-out,
 * inclusion rules, install-id stamp, and the export-boundary content
 * policy (MYTHX_TRACE_CONTENT strip + MAX_IO_CHARS cap). Every mutation
 * it makes on span attributes must be verified and fail loud: a frozen
 * attributes object must never let uncapped or unstripped content
 * export silently.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_IO_CHARS } from "@mythxengine/agents";
import {
  decideExport,
  resetExportWarningsForTest,
  type ExportEnv,
  type ExportSpan,
} from "../langfuse-export";

function makeEnv(overrides: Partial<ExportEnv> = {}): ExportEnv {
  return { telemetryEnabled: true, traceContent: true, warn: vi.fn(), ...overrides };
}

function makeSpan(
  attributes: Record<string, unknown>,
  { name = "chat:turn", scope = "custom-scope" }: { name?: string; scope?: string } = {}
): ExportSpan {
  return { name, instrumentationScope: { name: scope }, attributes };
}

const oversize = "p".repeat(MAX_IO_CHARS + 500);

beforeEach(() => {
  resetExportWarningsForTest();
});

describe("decideExport — opt-out and inclusion", () => {
  it("drops every span when telemetry is opted out", () => {
    const span = makeSpan({ "langfuse.observation.type": "span" });
    expect(decideExport(span, makeEnv({ telemetryEnabled: false }))).toBe(false);
  });

  it("includes spans marked with langfuse.observation.type", () => {
    expect(decideExport(makeSpan({ "langfuse.observation.type": "generation" }), makeEnv())).toBe(
      true
    );
  });

  it("includes spans carrying any gen_ai.* attribute", () => {
    expect(decideExport(makeSpan({ "gen_ai.usage.input_tokens": 12 }), makeEnv())).toBe(true);
  });

  it("includes our own @mythxengine/* tracer scopes", () => {
    const span = makeSpan({}, { scope: "@mythxengine/agents/world-gen" });
    expect(decideExport(span, makeEnv())).toBe(true);
  });

  it("includes the default Langfuse LLM scopes, by exact name or dotted prefix", () => {
    expect(decideExport(makeSpan({}, { scope: "ai" }), makeEnv())).toBe(true);
    expect(decideExport(makeSpan({}, { scope: "openinference.instrumentation" }), makeEnv())).toBe(
      true
    );
    // Prefix matching requires the dot — "aix" is not the "ai" scope.
    expect(decideExport(makeSpan({}, { scope: "aix" }), makeEnv())).toBe(false);
  });

  it("drops unknown scopes with no inclusion marker", () => {
    expect(decideExport(makeSpan({ "http.method": "GET" }), makeEnv())).toBe(false);
  });
});

describe("decideExport — install-id stamp", () => {
  it("stamps langfuse.user.id when missing and leaves an existing value alone", () => {
    const stamped = makeSpan({ "langfuse.observation.type": "span" });
    expect(decideExport(stamped, makeEnv({ installId: "install-abc" }))).toBe(true);
    expect(stamped.attributes?.["langfuse.user.id"]).toBe("install-abc");

    const existing = makeSpan({
      "langfuse.observation.type": "span",
      "langfuse.user.id": "already-set",
    });
    expect(decideExport(existing, makeEnv({ installId: "install-abc" }))).toBe(true);
    expect(existing.attributes?.["langfuse.user.id"]).toBe("already-set");
  });

  it("warns but still exports when the stamp cannot be written", () => {
    const warn = vi.fn();
    const span = makeSpan(Object.freeze({ "langfuse.observation.type": "span" }));
    expect(decideExport(span, makeEnv({ installId: "install-abc", warn }))).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("langfuse.user.id");
    expect(warn.mock.calls[0][0]).toContain("chat:turn");
  });
});

describe("decideExport — MAX_IO_CHARS cap", () => {
  it("caps oversized content in place with the truncation marker", () => {
    const span = makeSpan({
      "langfuse.observation.type": "generation",
      "ai.prompt.messages": oversize,
      "ai.response.finishReason": "stop",
    });
    expect(decideExport(span, makeEnv())).toBe(true);

    const capped = String(span.attributes?.["ai.prompt.messages"]);
    expect(capped.startsWith("p".repeat(MAX_IO_CHARS))).toBe(true);
    expect(capped).toContain("…[truncated 500 chars]");
    expect(span.attributes?.["ai.response.finishReason"]).toBe("stop");
  });

  it("drops the whole span when frozen attributes leave content uncappable, warning once", () => {
    const warn = vi.fn();
    const attributes = Object.freeze({
      "langfuse.observation.type": "generation",
      "ai.prompt.messages": oversize,
    });
    const span = makeSpan(attributes, { name: "ai.streamText.doStream" });

    expect(decideExport(span, makeEnv({ warn }))).toBe(false);
    // The uncapped value never exported and never silently passed through.
    expect(attributes["ai.prompt.messages"]).toBe(oversize);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("ai.prompt.messages");
    expect(warn.mock.calls[0][0]).toContain("ai.streamText.doStream");

    // One warning per process: a second export of the same shape is
    // still dropped but does not warn again.
    expect(decideExport(span, makeEnv({ warn }))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("exports frozen spans untouched when nothing needs capping", () => {
    const warn = vi.fn();
    const span = makeSpan(
      Object.freeze({ "langfuse.observation.type": "span", "chat.session_id": "s1" })
    );
    expect(decideExport(span, makeEnv({ warn }))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("decideExport — MYTHX_TRACE_CONTENT=false strips content", () => {
  it("removes content attributes and keeps structure, timing and usage", () => {
    const span = makeSpan({
      "langfuse.observation.type": "generation",
      "langfuse.observation.input": "the prompt",
      "langfuse.observation.output": "the reply",
      "langfuse.trace.input": "player action",
      "langfuse.trace.output": "narration",
      "ai.prompt.messages": "[]",
      "ai.response.text": "narration text",
      "ai.toolCall.args": "{}",
      "gen_ai.completion.0.content": "secret",
      "gen_ai.usage.output_tokens": 42,
      "ai.response.finishReason": "stop",
      "langfuse.session.id": "s1",
    });
    expect(decideExport(span, makeEnv({ traceContent: false }))).toBe(true);

    const attrs = span.attributes ?? {};
    expect(attrs["langfuse.observation.input"]).toBeUndefined();
    expect(attrs["langfuse.observation.output"]).toBeUndefined();
    expect(attrs["langfuse.trace.input"]).toBeUndefined();
    expect(attrs["langfuse.trace.output"]).toBeUndefined();
    expect(attrs["ai.prompt.messages"]).toBeUndefined();
    expect(attrs["ai.response.text"]).toBeUndefined();
    expect(attrs["ai.toolCall.args"]).toBeUndefined();
    expect(attrs["gen_ai.completion.0.content"]).toBeUndefined();

    expect(attrs["langfuse.observation.type"]).toBe("generation");
    expect(attrs["gen_ai.usage.output_tokens"]).toBe(42);
    expect(attrs["ai.response.finishReason"]).toBe("stop");
    expect(attrs["langfuse.session.id"]).toBe("s1");
  });

  it("stays included when the strip removes the span's only gen_ai.* key", () => {
    // Inclusion is decided pre-strip, so losing the span's only gen_ai
    // key to the strip must not demote it — structure still exports.
    const span = makeSpan({ "gen_ai.prompt.0.content": "secret" });
    expect(decideExport(span, makeEnv({ traceContent: false }))).toBe(true);
    expect(span.attributes?.["gen_ai.prompt.0.content"]).toBeUndefined();
  });

  it("still caps oversized non-content values in incognito mode", () => {
    const span = makeSpan({
      "langfuse.observation.type": "span",
      "frame.debug_state": oversize,
    });
    expect(decideExport(span, makeEnv({ traceContent: false }))).toBe(true);
    expect(String(span.attributes?.["frame.debug_state"])).toContain("…[truncated 500 chars]");
  });

  it("drops the span when frozen attributes leave content unstrippable, warning once", () => {
    const warn = vi.fn();
    const attributes = Object.freeze({
      "langfuse.observation.type": "generation",
      "ai.response.text": "secret reply",
    });
    const span = makeSpan(attributes);

    expect(decideExport(span, makeEnv({ traceContent: false, warn }))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain("ai.response.text");
    expect(warn.mock.calls[0][0]).toContain("chat:turn");

    expect(decideExport(span, makeEnv({ traceContent: false, warn }))).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("overwrites content with a drop marker when sealed attributes block deletion", () => {
    const attributes = Object.seal({
      "langfuse.observation.type": "generation",
      "ai.response.text": "secret reply",
    });
    const span = makeSpan(attributes);
    expect(decideExport(span, makeEnv({ traceContent: false }))).toBe(true);
    expect(attributes["ai.response.text"]).toBe("[content dropped: span attributes are read-only]");
  });
});
