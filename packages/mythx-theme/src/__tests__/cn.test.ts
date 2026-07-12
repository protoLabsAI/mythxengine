import { describe, it, expect } from "vitest";
import { cn } from "../lib/cn.js";

describe("cn", () => {
  it("joins class names", () => {
    expect(cn("a", "b", "c")).toBe("a b c");
  });

  it("drops falsy values", () => {
    expect(cn("a", false, null, undefined, "", "b")).toBe("a b");
  });

  it("flattens arrays and objects (clsx semantics)", () => {
    expect(cn(["a", { b: true, c: false }], "d")).toBe("a b d");
  });

  it("resolves tailwind conflicts, last one wins (tailwind-merge semantics)", () => {
    expect(cn("p-2", "p-4")).toBe("p-4");
    expect(cn("text-red-500", "text-blue-500")).toBe("text-blue-500");
  });

  it("keeps non-conflicting utilities", () => {
    expect(cn("p-2", "m-4")).toBe("p-2 m-4");
  });
});
