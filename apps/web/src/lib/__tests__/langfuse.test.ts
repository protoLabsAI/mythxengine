/**
 * getTelemetryConfig gates the AI SDK's experimental_telemetry: off without
 * Langfuse credentials, on with them — and content-free when the incognito
 * switch (MYTHX_TRACE_CONTENT=false) is set. The switch must cover the AI
 * SDK's own generation spans, not just setSpanIO/setTraceIO, or every
 * streamText call exports the full prompt and completion regardless.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTelemetryConfig } from "../langfuse";

beforeEach(() => {
  // Deterministic baseline on shells that export real Langfuse keys.
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "");
  vi.stubEnv("MYTHX_TRACE_CONTENT", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getTelemetryConfig", () => {
  it("disables telemetry without Langfuse credentials", () => {
    expect(getTelemetryConfig("frame-turn")).toEqual({
      experimental_telemetry: { isEnabled: false },
    });
  });

  it("enables telemetry with credentials, recording content by default", () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");

    const { experimental_telemetry } = getTelemetryConfig("frame-turn", {
      sessionId: "s1",
      turn: 7,
      skipped: undefined,
    });

    expect(experimental_telemetry).toEqual({
      isEnabled: true,
      functionId: "frame-turn",
      metadata: { sessionId: "s1", turn: 7 },
    });
    // No recordInputs/recordOutputs keys at all: the AI SDK's own default
    // (record) applies, exactly as before the switch was wired in.
    expect("recordInputs" in experimental_telemetry).toBe(false);
    expect("recordOutputs" in experimental_telemetry).toBe(false);
  });

  it("MYTHX_TRACE_CONTENT=false keeps telemetry on but records no content", () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
    vi.stubEnv("MYTHX_TRACE_CONTENT", "false");

    expect(getTelemetryConfig("frame-turn").experimental_telemetry).toEqual({
      isEnabled: true,
      functionId: "frame-turn",
      recordInputs: false,
      recordOutputs: false,
    });
  });

  it("stays disabled without credentials even when the switch is set", () => {
    vi.stubEnv("MYTHX_TRACE_CONTENT", "false");
    expect(getTelemetryConfig("frame-turn")).toEqual({
      experimental_telemetry: { isEnabled: false },
    });
  });
});
