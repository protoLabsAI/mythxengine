/**
 * readLLMSettingsSlice drops stored connections that fail ConnectionSchema
 * and resets an invalid assignment to the default — and says so with one
 * console.warn per dropped entry or reset (#1376).
 */

import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import { readLLMSettingsSlice, defaultLLMSettings } from "../SettingsContext";

const VALID = {
  id: "claude-code",
  kind: "anthropic-oauth",
  name: "Claude Code",
  availableModels: ["claude-haiku-4-5"],
  enabled: true,
};

const VALID_ASSIGNMENT = {
  tiers: { fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" } },
  roles: {},
};

describe("readLLMSettingsSlice", () => {
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it("warns once naming a dropped connection by id and keeps the valid ones", () => {
    const out = readLLMSettingsSlice({
      connections: [VALID, { id: "broken", kind: "not-a-kind", name: "Broken" }],
      assignment: VALID_ASSIGNMENT,
    });

    expect(out.connections.map((c) => c.id)).toEqual(["claude-code"]);
    expect(out.assignment).toEqual(VALID_ASSIGNMENT);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('"broken"');
  });

  it("warns once per dropped connection, naming unreadable ids by index", () => {
    const out = readLLMSettingsSlice({
      connections: [42, VALID, { id: "bad", kind: "anthropic-oauth" }],
      assignment: VALID_ASSIGNMENT,
    });

    expect(out.connections.map((c) => c.id)).toEqual(["claude-code"]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[0]?.[0])).toContain("index 0");
    expect(String(warn.mock.calls[1]?.[0])).toContain('"bad"');
  });

  it("warns once when an invalid stored assignment is reset to the default", () => {
    const out = readLLMSettingsSlice({
      connections: [VALID],
      assignment: { tiers: "nope" },
    });

    expect(out.assignment).toEqual(defaultLLMSettings.assignment);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("assignment");
  });

  it("stays silent for a valid slice and for a missing slice", () => {
    readLLMSettingsSlice({ connections: [VALID], assignment: VALID_ASSIGNMENT });
    const empty = readLLMSettingsSlice(undefined);

    expect(empty).toEqual(defaultLLMSettings);
    expect(warn).not.toHaveBeenCalled();
  });
});
