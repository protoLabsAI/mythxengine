/**
 * Unit tests for the stale-probe guard. These directly exercise the pure
 * helper that decides whether a health-check result still applies to the
 * row we probed.
 */

import { describe, it, expect } from "vitest";
import type { Connection, ConnectionHealth } from "@mythxengine/agents/config";
import { applyProbedHealth, probedIdentityFor } from "../apply-probed-health";

function makeAnthropic(
  overrides: Partial<Extract<Connection, { kind: "anthropic" }>> = {}
): Connection {
  return {
    id: "c1",
    kind: "anthropic",
    name: "Anthropic",
    apiKey: "sk-original",
    baseUrl: "https://api.anthropic.com",
    availableModels: ["claude-opus-4-7"],
    enabled: true,
    ...overrides,
  };
}

function makeOpenAI(
  overrides: Partial<Extract<Connection, { kind: "openai-compatible" }>> = {}
): Connection {
  return {
    id: "c2",
    kind: "openai-compatible",
    name: "Gateway",
    apiKey: "sk-gw",
    baseUrl: "https://gateway.example/v1",
    availableModels: ["llama-3.3-70b"],
    enabled: true,
    ...overrides,
  };
}

const HEALTH: ConnectionHealth = {
  status: "ok",
  latency: 142,
  lastCheck: "2026-05-05T00:00:00Z",
};

describe("applyProbedHealth", () => {
  it("applies health when the row still has the same probe-relevant fields", () => {
    const conn = makeAnthropic();
    const probed = probedIdentityFor(conn);
    const out = applyProbedHealth([conn], probed, HEALTH);
    expect(out[0].health).toEqual(HEALTH);
  });

  it("drops the result when baseUrl was edited mid-flight", () => {
    const before = makeAnthropic();
    const probed = probedIdentityFor(before);
    const after = makeAnthropic({ baseUrl: "https://gateway.example" });
    const out = applyProbedHealth([after], probed, HEALTH);
    expect(out[0].health).toBeUndefined();
    // Identity-preserving — same object reference returned for the row.
    expect(out[0]).toBe(after);
  });

  it("drops the result when apiKey was edited mid-flight", () => {
    const before = makeAnthropic();
    const probed = probedIdentityFor(before);
    const after = makeAnthropic({ apiKey: "sk-rotated" });
    const out = applyProbedHealth([after], probed, HEALTH);
    expect(out[0].health).toBeUndefined();
  });

  it("drops the result when the connection's kind changed", () => {
    const before = makeAnthropic();
    const probed = probedIdentityFor(before);
    // User couldn't actually change kind in edit mode (the select is locked),
    // but if a connection is deleted + recreated under the same id this is
    // still a stale probe.
    const after: Connection = {
      id: "c1",
      kind: "anthropic-oauth",
      name: "Renamed",
      availableModels: [],
      enabled: true,
    };
    const out = applyProbedHealth([after], probed, HEALTH);
    expect(out[0].health).toBeUndefined();
  });

  it("drops the result when an OAuth source was edited mid-flight", () => {
    const before: Connection = {
      id: "c1",
      kind: "anthropic-oauth",
      name: "Claude OAuth",
      oauthSource: "claude-cli",
      availableModels: ["claude-opus-4-7"],
      enabled: true,
    };
    const probed = probedIdentityFor(before);
    const after: Connection = { ...before, oauthSource: "keychain" };
    const out = applyProbedHealth([after], probed, HEALTH);
    expect(out[0].health).toBeUndefined();
  });

  it("drops the result when the probed row has been removed", () => {
    const probed = probedIdentityFor(makeAnthropic());
    const remaining = makeOpenAI();
    const out = applyProbedHealth([remaining], probed, HEALTH);
    // openai row must be untouched.
    expect(out[0]).toBe(remaining);
  });

  it("only updates the matching id, leaving siblings untouched", () => {
    const a = makeAnthropic();
    const b = makeOpenAI();
    const probed = probedIdentityFor(a);
    const out = applyProbedHealth([a, b], probed, HEALTH);
    expect(out[0].health).toEqual(HEALTH);
    expect(out[1]).toBe(b);
  });

  it("treats undefined and missing baseUrl as equal (anthropic baseUrl is optional)", () => {
    const before = makeAnthropic({ baseUrl: undefined });
    const probed = probedIdentityFor(before);
    const after = makeAnthropic({ baseUrl: undefined });
    const out = applyProbedHealth([after], probed, HEALTH);
    expect(out[0].health).toEqual(HEALTH);
  });
});

describe("probedIdentityFor", () => {
  it("captures kind + baseUrl + apiKey for anthropic", () => {
    const id = probedIdentityFor(makeAnthropic());
    expect(id).toEqual({
      id: "c1",
      kind: "anthropic",
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-original",
      oauthSource: undefined,
    });
  });

  it("captures oauthSource for anthropic-oauth (apiKey/baseUrl undefined)", () => {
    const conn: Connection = {
      id: "c1",
      kind: "anthropic-oauth",
      name: "OAuth",
      oauthSource: "keychain",
      availableModels: [],
      enabled: true,
    };
    const id = probedIdentityFor(conn);
    expect(id).toEqual({
      id: "c1",
      kind: "anthropic-oauth",
      baseUrl: undefined,
      apiKey: undefined,
      oauthSource: "keychain",
    });
  });
});
