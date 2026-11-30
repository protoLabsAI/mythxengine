/**
 * useConfigReady — `llmReady` means every tier has a model assigned on an
 * existing, enabled connection (#1351). A connection alone is not enough:
 * a fresh install with a connection but no tier assignment would start a
 * game whose first turn fails.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Connection, TierRoleAssignment } from "@mythxengine/agents/config";
import { useConfigReady } from "../use-config-ready";

const state = vi.hoisted(() => ({
  connections: [] as Connection[],
  assignment: { tiers: {}, roles: {} } as TierRoleAssignment,
}));

vi.mock("@/contexts/SettingsContext", () => ({
  useSettings: () => ({
    settings: {
      llm: { connections: state.connections, assignment: state.assignment },
      imageGen: { pixelgenUrl: "" },
    },
  }),
}));

function connection(id: string, enabled = true): Connection {
  return {
    id,
    name: id,
    kind: "openai-compatible",
    baseUrl: "http://localhost:1234/v1",
    availableModels: ["model-a"],
    enabled,
  };
}

function allTiers(connectionId: string, modelId = "model-a"): TierRoleAssignment["tiers"] {
  return {
    fast: { connectionId, modelId },
    smart: { connectionId, modelId },
    creative: { connectionId, modelId },
  };
}

function llmReady(): boolean {
  return renderHook(() => useConfigReady()).result.current.llmReady;
}

beforeEach(() => {
  state.connections = [connection("local")];
  state.assignment = { tiers: allTiers("local"), roles: {} };
});

describe("useConfigReady — llmReady", () => {
  it("is true when every tier is assigned to an enabled connection with a modelId", () => {
    expect(llmReady()).toBe(true);
  });

  it("is false with no connections at all", () => {
    state.connections = [];
    state.assignment = { tiers: {}, roles: {} };
    expect(llmReady()).toBe(false);
  });

  it("is false when connections exist but no tier is assigned", () => {
    state.assignment = { tiers: {}, roles: {} };
    expect(llmReady()).toBe(false);
  });

  it("is false when connections exist but one tier is unassigned", () => {
    const { creative: _omitted, ...rest } = allTiers("local");
    state.assignment = { tiers: rest, roles: {} };
    expect(llmReady()).toBe(false);
  });

  it("is false when a tier points at a deleted connection", () => {
    state.assignment = {
      tiers: { ...allTiers("local"), smart: { connectionId: "gone", modelId: "model-a" } },
      roles: {},
    };
    expect(llmReady()).toBe(false);
  });

  it("is false when a tier points at a disabled connection", () => {
    state.connections = [connection("local"), connection("off", false)];
    state.assignment = {
      tiers: { ...allTiers("local"), fast: { connectionId: "off", modelId: "model-a" } },
      roles: {},
    };
    expect(llmReady()).toBe(false);
  });

  it("is false when a tier has an empty modelId", () => {
    state.assignment = {
      tiers: { ...allTiers("local"), creative: { connectionId: "local", modelId: "" } },
      roles: {},
    };
    expect(llmReady()).toBe(false);
  });

  it("treats a persisted connection without an `enabled` field as enabled, like ConnectionSchema", () => {
    // localStorage is read without the schema parse, so `enabled` can be
    // absent; the server resolver defaults it to true and resolves models.
    const { enabled: _omitted, ...rest } = connection("local");
    void _omitted;
    state.connections = [rest as Connection];
    expect(llmReady()).toBe(true);
  });

  it("ignores role overrides — every tier still needs its own assignment", () => {
    state.assignment = {
      tiers: {},
      roles: { orchestrator: { connectionId: "local", modelId: "model-a" } },
    };
    expect(llmReady()).toBe(false);
  });
});
