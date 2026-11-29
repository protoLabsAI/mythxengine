/** canonicalJson keys the repeat-call guard: equal inputs must give equal strings (#1307). */

import { describe, expect, it } from "vitest";
import { canonicalJson } from "../api-sdk-turn";

describe("canonicalJson", () => {
  it("gives the same string for the same keys in a different order", () => {
    const a = canonicalJson({ id: "npc-1", kind: "npc", depth: 2 });
    const b = canonicalJson({ depth: 2, kind: "npc", id: "npc-1" });
    expect(a).toBe(b);
    expect(a).toBe('{"depth":2,"id":"npc-1","kind":"npc"}');
  });

  it("drops keys whose value is undefined", () => {
    expect(canonicalJson({ id: "npc-1", sessionId: undefined })).toBe(
      canonicalJson({ id: "npc-1" })
    );
    expect(canonicalJson({ id: "npc-1", sessionId: undefined })).toBe('{"id":"npc-1"}');
  });

  it("keeps array order", () => {
    expect(canonicalJson(["b", "a", "c"])).toBe('["b","a","c"]');
    expect(canonicalJson({ ids: [2, 1] })).not.toBe(canonicalJson({ ids: [1, 2] }));
  });

  it("sorts nested object keys, including objects inside arrays", () => {
    const a = canonicalJson({
      query: { name: "Rook", filter: { type: "npc", area: "wharf" } },
      items: [{ y: 1, x: 2 }],
    });
    const b = canonicalJson({
      items: [{ x: 2, y: 1 }],
      query: { filter: { area: "wharf", type: "npc" }, name: "Rook" },
    });
    expect(a).toBe(b);
    expect(a).toBe(
      '{"items":[{"x":2,"y":1}],"query":{"filter":{"area":"wharf","type":"npc"},"name":"Rook"}}'
    );
  });

  it("serializes NaN, Infinity and -0 as JSON.stringify does", () => {
    expect(canonicalJson({ a: Number.NaN, b: Number.POSITIVE_INFINITY, c: -0 })).toBe(
      '{"a":null,"b":null,"c":0}'
    );
  });
});
