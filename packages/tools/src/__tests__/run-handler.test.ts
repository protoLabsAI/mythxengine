/**
 * runToolHandler / dropSessionSnapshot (#828)
 */

import { describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@mythxengine/types";
import { dropSessionSnapshot, runToolHandler } from "../adapters/run-handler.js";

function ctxWith(discard: (id: string) => void, sessionId?: string): ToolContext {
  return { sessionId, sessions: { discard } } as unknown as ToolContext;
}

describe("runToolHandler", () => {
  it("returns the handler's result and drops nothing", async () => {
    const discard = vi.fn();
    await expect(
      runToolHandler(async () => 7, { sessionId: "s1" }, ctxWith(discard))
    ).resolves.toBe(7);
    expect(discard).not.toHaveBeenCalled();
  });

  it("drops the session snapshot and rethrows the handler's error", async () => {
    const discard = vi.fn();
    const failure = new Error("failed after mutating");
    await expect(
      runToolHandler(() => Promise.reject(failure), { sessionId: "s1" }, ctxWith(discard))
    ).rejects.toBe(failure);
    expect(discard).toHaveBeenCalledWith("s1");
  });

  it("keeps the handler's error when dropping the snapshot fails", async () => {
    const failure = new Error("the real failure");
    const discard = vi.fn(() => {
      throw new Error("discard unavailable");
    });
    await expect(
      runToolHandler(() => Promise.reject(failure), { sessionId: "s1" }, ctxWith(discard))
    ).rejects.toBe(failure);
  });
});

describe("dropSessionSnapshot", () => {
  it("drops both the host's session and the input's when they differ", () => {
    const discard = vi.fn();
    dropSessionSnapshot({ sessionId: "from-input" }, ctxWith(discard, "from-host"));
    expect(discard.mock.calls.map(([id]) => id).sort()).toEqual(["from-host", "from-input"]);
  });

  it("drops one session once when they match, and none without an id", () => {
    const discard = vi.fn();
    dropSessionSnapshot({ sessionId: "s1" }, ctxWith(discard, "s1"));
    dropSessionSnapshot({}, ctxWith(discard));
    expect(discard.mock.calls).toEqual([["s1"]]);
  });
});
