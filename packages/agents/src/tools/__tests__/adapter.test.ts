/**
 * Both LangChain adapters drop the session's cached snapshot when a tool
 * throws (#828), so a handler that mutated the session before failing
 * doesn't leave its half-applied change for the next read.
 */

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import { toStructuredTool, toStructuredTools } from "../adapter.js";

const failure = new Error("failed after mutating");

const throwingTool = {
  name: "throws_after_mutating",
  description: "Mutates the session, then throws",
  inputSchema: z.object({ sessionId: z.string() }),
  handler: async (): Promise<unknown> => {
    throw failure;
  },
};

function context(invalidate: (id?: string) => void): ToolContext {
  return { sessions: { invalidate } } as unknown as ToolContext;
}

describe("LangChain tool adapters", () => {
  it("toStructuredTool drops the session snapshot and rethrows", async () => {
    const invalidate = vi.fn();
    const tool = toStructuredTool(throwingTool as never, () => context(invalidate));

    await expect(tool.invoke({ sessionId: "s1" })).rejects.toBe(failure);
    expect(invalidate).toHaveBeenCalledWith("s1");
  });

  it("toStructuredTools drops the session snapshot and rethrows", async () => {
    const invalidate = vi.fn();
    const [tool] = toStructuredTools([throwingTool], () => context(invalidate));

    await expect(tool.invoke({ sessionId: "s1" })).rejects.toBe(failure);
    expect(invalidate).toHaveBeenCalledWith("s1");
  });
});
