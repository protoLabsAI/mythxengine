/**
 * Unit tests for the sole-connection auto-assignment (#1351): one enabled
 * connection fills every unassigned tier, never overwrites, and stays out
 * of the way when the choice isn't unambiguous.
 */

import { describe, it, expect } from "vitest";
import type { Connection, TierRoleAssignment } from "@mythxengine/agents/config";
import { autoAssignSoleConnection } from "../auto-assign";

const CLAUDE_MODELS = ["claude-opus-4-7", "claude-sonnet-4-6", "claude-haiku-4-5"];

function makeOAuth(
  overrides: Partial<Extract<Connection, { kind: "anthropic-oauth" }>> = {}
): Connection {
  return {
    id: "claude-code",
    kind: "anthropic-oauth",
    name: "Claude Code",
    availableModels: CLAUDE_MODELS,
    enabled: true,
    ...overrides,
  };
}

function makeOpenAI(
  overrides: Partial<Extract<Connection, { kind: "openai-compatible" }>> = {}
): Connection {
  return {
    id: "gateway",
    kind: "openai-compatible",
    name: "Gateway",
    baseUrl: "https://gateway.example/v1",
    availableModels: ["gpt-4o", "gpt-4o-mini"],
    enabled: true,
    ...overrides,
  };
}

const EMPTY: TierRoleAssignment = { tiers: {}, roles: {} };

describe("autoAssignSoleConnection", () => {
  it("fills fast with haiku and smart + creative with sonnet from one Claude connection", () => {
    expect(autoAssignSoleConnection([makeOAuth()], EMPTY)).toEqual({
      tiers: {
        fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" },
        smart: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
        creative: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
      },
      roles: {},
    });
  });

  it("keeps existing tier assignments and role overrides, filling only the gaps", () => {
    const assignment: TierRoleAssignment = {
      tiers: { creative: { connectionId: "claude-code", modelId: "claude-opus-4-7" } },
      roles: { orchestrator: { connectionId: "claude-code", modelId: "claude-opus-4-7" } },
    };
    expect(autoAssignSoleConnection([makeOAuth()], assignment)).toEqual({
      tiers: {
        fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" },
        smart: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
        creative: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
      },
      roles: { orchestrator: { connectionId: "claude-code", modelId: "claude-opus-4-7" } },
    });
  });

  it("does not mutate the input assignment", () => {
    const assignment: TierRoleAssignment = { tiers: {}, roles: {} };
    autoAssignSoleConnection([makeOAuth()], assignment);
    expect(assignment).toEqual({ tiers: {}, roles: {} });
  });

  it("returns null with two enabled connections", () => {
    expect(autoAssignSoleConnection([makeOAuth(), makeOpenAI()], EMPTY)).toBeNull();
  });

  it("returns null when the sole connection is disabled", () => {
    expect(autoAssignSoleConnection([makeOAuth({ enabled: false })], EMPTY)).toBeNull();
  });

  it("uses the sole ENABLED connection when the others are disabled", () => {
    const out = autoAssignSoleConnection([makeOAuth({ enabled: false }), makeOpenAI()], EMPTY);
    expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId: "gpt-4o-mini" });
  });

  it("returns null when the connection has no available models", () => {
    expect(autoAssignSoleConnection([makeOAuth({ availableModels: [] })], EMPTY)).toBeNull();
  });

  it("returns null when every tier is already assigned", () => {
    const ref = { connectionId: "claude-code", modelId: "claude-opus-4-7" };
    const assignment: TierRoleAssignment = {
      tiers: { fast: ref, smart: ref, creative: ref },
      roles: {},
    };
    expect(autoAssignSoleConnection([makeOAuth()], assignment)).toBeNull();
  });

  it("returns null with no connections", () => {
    expect(autoAssignSoleConnection([], EMPTY)).toBeNull();
  });

  it("falls back to mini/flash for fast and to the first model otherwise", () => {
    const out = autoAssignSoleConnection(
      [makeOpenAI({ availableModels: ["llama-3.3-70b", "gemini-2.0-flash"] })],
      EMPTY
    );
    expect(out?.tiers).toEqual({
      fast: { connectionId: "gateway", modelId: "gemini-2.0-flash" },
      smart: { connectionId: "gateway", modelId: "llama-3.3-70b" },
      creative: { connectionId: "gateway", modelId: "llama-3.3-70b" },
    });
  });

  it("picks the flash model for fast over a gemini pro model (#1370: 'gemini' is not 'mini')", () => {
    const out = autoAssignSoleConnection(
      [makeOpenAI({ availableModels: ["gemini-2.5-pro", "gemini-2.5-flash"] })],
      EMPTY
    );
    expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId: "gemini-2.5-flash" });
  });

  it("still matches mini as a token", () => {
    const out = autoAssignSoleConnection(
      [makeOpenAI({ availableModels: ["gpt-4.1", "o4-mini"] })],
      EMPTY
    );
    expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId: "o4-mini" });
  });

  it.each(["gpt-4o-mini:free", "o3_mini", "openai/gpt-4o-mini"])(
    "matches mini delimited by _, : or / (%s) (#1376)",
    (modelId) => {
      const out = autoAssignSoleConnection(
        [makeOpenAI({ availableModels: ["gpt-4.1", modelId] })],
        EMPTY
      );
      expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId });
    }
  );

  it("never reads gemini as mini under the wider separators (#1376)", () => {
    const out = autoAssignSoleConnection(
      [
        makeOpenAI({
          availableModels: ["llama-3.3-70b", "google/gemini-2.0-pro:free", "vendor_gemini_2"],
        }),
      ],
      EMPTY
    );
    // No haiku/mini/flash token anywhere: fast falls back to the first model.
    expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId: "llama-3.3-70b" });
  });

  it("picks gemini-2.0-flash for fast via flash, not mini, alongside a mini model", () => {
    const out = autoAssignSoleConnection(
      [
        makeOpenAI({
          availableModels: ["llama-3.3-70b", "openai/gpt-4o-mini", "gemini-2.0-flash"],
        }),
      ],
      EMPTY
    );
    expect(out?.tiers.fast).toEqual({ connectionId: "gateway", modelId: "openai/gpt-4o-mini" });
  });

  it("refills a tier that points at a deleted connection", () => {
    const assignment: TierRoleAssignment = {
      tiers: {
        fast: { connectionId: "deleted", modelId: "old-model" },
        smart: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
        creative: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
      },
      roles: {},
    };
    expect(autoAssignSoleConnection([makeOAuth()], assignment)?.tiers).toEqual({
      fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" },
      smart: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
      creative: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
    });
  });

  it("refills a tier that points at a disabled connection", () => {
    const assignment: TierRoleAssignment = {
      tiers: {
        fast: { connectionId: "claude-code", modelId: "claude-haiku-4-5" },
        smart: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
        creative: { connectionId: "claude-code", modelId: "claude-opus-4-7" },
      },
      roles: {},
    };
    const out = autoAssignSoleConnection([makeOAuth({ enabled: false }), makeOpenAI()], assignment);
    expect(out?.tiers).toEqual({
      fast: { connectionId: "gateway", modelId: "gpt-4o-mini" },
      smart: { connectionId: "gateway", modelId: "gpt-4o" },
      creative: { connectionId: "gateway", modelId: "gpt-4o" },
    });
  });

  it("keeps a tier on the enabled connection while refilling a stale one", () => {
    const assignment: TierRoleAssignment = {
      tiers: {
        fast: { connectionId: "gateway", modelId: "gpt-4o" },
        smart: { connectionId: "claude-code", modelId: "claude-sonnet-4-6" },
      },
      roles: {},
    };
    const out = autoAssignSoleConnection([makeOAuth({ enabled: false }), makeOpenAI()], assignment);
    expect(out?.tiers).toEqual({
      fast: { connectionId: "gateway", modelId: "gpt-4o" },
      smart: { connectionId: "gateway", modelId: "gpt-4o" },
      creative: { connectionId: "gateway", modelId: "gpt-4o" },
    });
  });
});
