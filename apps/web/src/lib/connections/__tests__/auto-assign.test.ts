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
});
