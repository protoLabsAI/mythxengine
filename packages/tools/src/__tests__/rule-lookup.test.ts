/**
 * rule_lookup tool — exhaustive content-block rendering.
 *
 * Guards the zod-4 migration. `renderBlock` switches over the content-block
 * union inferred from the rulebook schema; under zod 4 TypeScript no longer
 * proves that switch exhaustive, so it now ends in a `default` that calls
 * `assertNever`. These tests pin both halves of that guard:
 *   - runtime: every real rulebook entry renders without hitting `default`;
 *   - runtime: `assertNever` throws if an unhandled kind ever reaches it;
 *   - compile-time (`@ts-expect-error`): `assertNever` only accepts `never`,
 *     so any still-inhabited (i.e. unhandled) block kind is a type error —
 *     exactly how the default branch would reject a forgotten block kind.
 */

import { describe, it, expect, vi } from "vitest";
import type { ToolContext, IWorldPackManager, IEventBus } from "@mythxengine/types";
import { rulebook, buildRulebookIndex } from "@mythxengine/rulebook";
import type { ContentBlock } from "@mythxengine/rulebook";
import { getDefaultRulesContext } from "@mythxengine/engine";
import { lookupRuleTool, assertNever } from "../lookup/rule-lookup.js";
import { createSessionManagerDouble } from "./helpers/session-manager-double.js";

// The lookup handler ignores ctx, but the SharedTool signature requires one.
function createContext(): ToolContext {
  const worldPacks: IWorldPackManager = {
    get: vi.fn(async () => null),
    save: vi.fn(),
    create: vi.fn(),
    replaceIfUnchanged: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
  const eventBus: IEventBus = {
    publish: vi.fn(),
    subscribe: vi.fn(() => () => {}),
    psubscribe: vi.fn(() => () => {}),
  };
  return {
    sessions: createSessionManagerDouble(new Map()),
    worldPacks,
    getRules: vi.fn(async () => getDefaultRulesContext()),
    eventBus,
  };
}

describe("lookupRuleTool content-block rendering", () => {
  it("renders every rulebook entry to markdown without hitting the exhaustive default", async () => {
    const ctx = createContext();
    const entryIds = [...buildRulebookIndex(rulebook).entries.keys()];
    expect(entryIds.length).toBeGreaterThan(0);

    for (const entryId of entryIds) {
      const result = await lookupRuleTool.handler({ entryId }, ctx);
      expect(result.kind).toBe("entry");
      if (result.kind === "entry") {
        expect(result.markdown.length).toBeGreaterThan(0);
      }
    }
  });
});

describe("assertNever exhaustiveness guard", () => {
  it("throws if an unhandled block kind reaches the default branch at runtime", () => {
    // Simulate a block kind the switch never handled — the value escapes
    // narrowing to `never` only when a new kind is added without a case.
    const unhandled = { kind: "mystery-block" } as unknown as never;
    expect(() => assertNever(unhandled)).toThrow(/Unhandled content block kind/);
  });

  it("is a compile-time guard: assertNever only accepts `never` (type-level)", () => {
    // Referenced, never invoked — the type check lives in the function body.
    expect(typeof _assertNeverRejectsInhabitedKinds).toBe("function");
  });
});

// Compile-time exhaustiveness guard (never executed). `assertNever` accepts
// only `never`; a real `ContentBlock` is still inhabited, so passing one is a
// type error. If `renderBlock`'s switch ever stopped handling a block kind,
// the leftover kind would reach its `default` and fail to compile the same way.
function _assertNeverRejectsInhabitedKinds(block: ContentBlock): never {
  // @ts-expect-error — ContentBlock is not assignable to `never`.
  return assertNever(block);
}
