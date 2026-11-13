/**
 * Tests for the connections schema — the version-stable defaults and the
 * partial (non-exhaustive) per-role override map. The role map must stay a
 * partial map on both zod 3 and zod 4: zod 4 would make an enum-keyed
 * `z.record` exhaustive, which would reject a config overriding only one role.
 */

import { describe, it, expect } from "vitest";
import {
  ConnectionsConfigSchema,
  TierRoleAssignmentSchema,
  RPG_AGENT_ROLES,
  type TierRoleAssignment,
} from "../connections-schema.js";

describe("ConnectionsConfigSchema defaults", () => {
  it("parse({}) yields the fully-defaulted config", () => {
    expect(ConnectionsConfigSchema.parse({})).toEqual({
      version: 1,
      connections: [],
      assignment: { tiers: {}, roles: {} },
    });
  });

  it("assignment default fills tiers and roles", () => {
    const parsed = ConnectionsConfigSchema.parse({ connections: [] });
    expect(parsed.assignment).toEqual({ tiers: {}, roles: {} });
  });
});

describe("TierRoleAssignment role overrides are partial", () => {
  it("accepts a config naming only one role", () => {
    const parsed = ConnectionsConfigSchema.parse({
      assignment: {
        roles: { "world-generator": { connectionId: "c1", modelId: "m1" } },
      },
    });
    expect(parsed.assignment.roles).toEqual({
      "world-generator": { connectionId: "c1", modelId: "m1" },
    });
    expect(parsed.assignment.tiers).toEqual({});
  });

  it("accepts an empty role map (no role is required)", () => {
    expect(TierRoleAssignmentSchema.parse({ roles: {} }).roles).toEqual({});
    // Every canonical role is individually optional.
    for (const role of RPG_AGENT_ROLES) {
      const parsed = TierRoleAssignmentSchema.parse({
        roles: { [role]: { connectionId: "c", modelId: "m" } },
      });
      expect(parsed.roles[role]).toEqual({ connectionId: "c", modelId: "m" });
    }
  });

  it("rejects a key outside the role enum (strict)", () => {
    expect(
      TierRoleAssignmentSchema.safeParse({
        roles: { "not-a-role": { connectionId: "c", modelId: "m" } },
      }).success
    ).toBe(false);
  });

  it("infers a type that allows any subset of roles", () => {
    // Type-level assertion: a single-role literal is assignable.
    const single: TierRoleAssignment = {
      tiers: {},
      roles: { orchestrator: { connectionId: "c", modelId: "m" } },
    };
    expect(single.roles.orchestrator?.connectionId).toBe("c");
  });
});
