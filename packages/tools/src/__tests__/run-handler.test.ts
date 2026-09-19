/**
 * runToolHandler / dropSessionSnapshot (#828)
 */

import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@mythxengine/types";
import { dropSessionSnapshot, runToolHandler } from "../adapters/run-handler.js";

function ctxWith(invalidate: (id?: string) => void, sessionId?: string): ToolContext {
  return { sessionId, sessions: { invalidate } } as unknown as ToolContext;
}

describe("runToolHandler", () => {
  it("returns the handler's result and drops nothing", async () => {
    const invalidate = vi.fn();
    await expect(
      runToolHandler(async () => 7, { sessionId: "s1" }, ctxWith(invalidate))
    ).resolves.toBe(7);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it("drops the session snapshot and rethrows the handler's error", async () => {
    const invalidate = vi.fn();
    const failure = new Error("failed after mutating");
    await expect(
      runToolHandler(() => Promise.reject(failure), { sessionId: "s1" }, ctxWith(invalidate))
    ).rejects.toBe(failure);
    expect(invalidate).toHaveBeenCalledWith("s1");
  });

  it("keeps the handler's error when dropping the snapshot fails", async () => {
    const failure = new Error("the real failure");
    const invalidate = vi.fn(() => {
      throw new Error("invalidate unavailable");
    });
    await expect(
      runToolHandler(() => Promise.reject(failure), { sessionId: "s1" }, ctxWith(invalidate))
    ).rejects.toBe(failure);
  });
});

describe("dropSessionSnapshot", () => {
  it("drops both the host's session and the input's when they differ", () => {
    const invalidate = vi.fn();
    dropSessionSnapshot({ sessionId: "from-input" }, ctxWith(invalidate, "from-host"));
    expect(invalidate.mock.calls.map(([id]) => id).sort()).toEqual(["from-host", "from-input"]);
  });

  it("drops one session once when they match, and none without an id", () => {
    const invalidate = vi.fn();
    dropSessionSnapshot({ sessionId: "s1" }, ctxWith(invalidate, "s1"));
    dropSessionSnapshot({}, ctxWith(invalidate));
    expect(invalidate.mock.calls).toEqual([["s1"]]);
  });
});
