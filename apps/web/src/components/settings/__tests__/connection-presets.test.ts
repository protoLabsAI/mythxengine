/**
 * Sanity tests for the connection-preset table. These guard against subtle
 * regressions: a preset whose openai-compatible kind drops baseUrl, an id
 * collision, or a ConnectionKind that doesn't match the schema.
 */

import { describe, it, expect } from "vitest";
import { CONNECTION_PRESETS, CUSTOM_PRESET_ID, findPreset } from "../connection-presets";

describe("CONNECTION_PRESETS", () => {
  it("has unique ids", () => {
    const ids = CONNECTION_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("never reuses the custom-preset sentinel", () => {
    expect(CONNECTION_PRESETS.some((p) => p.id === CUSTOM_PRESET_ID)).toBe(false);
  });

  it("every openai-compatible preset has a baseUrl (schema requires it)", () => {
    for (const p of CONNECTION_PRESETS) {
      if (p.kind === "openai-compatible") {
        expect(p.baseUrl).toBeTruthy();
        expect(p.baseUrl).toMatch(/^https?:\/\//);
      }
    }
  });

  it("every preset has a non-empty defaultName", () => {
    for (const p of CONNECTION_PRESETS) {
      expect(p.defaultName.length).toBeGreaterThan(0);
    }
  });

  it("the Claude OAuth preset defaults to auto-detect instead of pinning the CLI file", () => {
    const preset = CONNECTION_PRESETS.find((p) => p.kind === "anthropic-oauth");
    expect(preset).toBeDefined();
    expect(preset?.oauthSource).toBeUndefined();
  });
});

describe("findPreset", () => {
  it("returns the matching preset by id", () => {
    const groq = findPreset("groq");
    expect(groq?.kind).toBe("openai-compatible");
    expect(groq?.baseUrl).toBe("https://api.groq.com/openai/v1");
  });

  it("returns undefined for unknown ids", () => {
    expect(findPreset("not-a-real-preset")).toBeUndefined();
  });

  it("returns undefined for the custom sentinel", () => {
    // findPreset is the lookup helper for "name resolves to a real preset" —
    // CUSTOM_PRESET_ID is the sentinel for "no preset", so callers should
    // get nothing back rather than a synthetic empty record.
    expect(findPreset(CUSTOM_PRESET_ID)).toBeUndefined();
  });
});
