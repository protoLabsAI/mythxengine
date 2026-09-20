/**
 * createWorldRulesResolver (#793)
 *
 * Verifies:
 *   - A session with no world pack, or whose pack is missing, gets the defaults
 *   - A pack's rules block is applied
 *   - Rules are cached per pack object: the same object reuses them, and a
 *     new object (the store re-read a changed pack) rebuilds them
 */

import { describe, it, expect, vi } from "vitest";
import type { IWorldPackManager, SessionState } from "@mythxengine/types";
import { createEmptySession } from "@mythxengine/types";
import { getDefaultRulesContext, type RulesContext } from "@mythxengine/engine";
import { createWorldRulesResolver } from "../context/world-rules.js";

function sessionOn(worldPackId?: string): SessionState {
  const session = createEmptySession("s1", "s1");
  session.worldPackId = worldPackId;
  return session;
}

function storeServing(pack: () => unknown): IWorldPackManager {
  return {
    get: vi.fn(async () => pack()),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
}

const partialThreshold = (rules: unknown) =>
  (rules as RulesContext).rules.mechanics.outcomeThresholds.partial;

describe("createWorldRulesResolver", () => {
  it("uses the default rules without a world pack or when the pack is missing", async () => {
    const resolve = createWorldRulesResolver(storeServing(() => null));
    expect(await resolve(sessionOn())).toEqual(getDefaultRulesContext());
    expect(await resolve(sessionOn("gone"))).toEqual(getDefaultRulesContext());
  });

  it("applies the pack's rules and rebuilds them when the store serves a new pack", async () => {
    let pack: unknown = { rules: { mechanics: { outcomeThresholds: { partial: -2 } } } };
    const resolve = createWorldRulesResolver(storeServing(() => pack));

    const first = await resolve(sessionOn("w"));
    expect(partialThreshold(first)).toBe(-2);
    expect(await resolve(sessionOn("w"))).toBe(first);

    pack = { rules: { mechanics: { outcomeThresholds: { partial: -6 } } } };
    expect(partialThreshold(await resolve(sessionOn("w")))).toBe(-6);
  });
});
