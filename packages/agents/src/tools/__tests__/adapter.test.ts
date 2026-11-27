/**
 * Both LangChain adapters drop the session's cached snapshot when a tool
 * throws (#828), so a handler that mutated the session before failing
 * doesn't leave its half-applied change for the next read. On success they
 * pass a string result through untouched and JSON-encode anything else
 * (#961); `filterTools` keeps only the named tools.
 */

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ToolContext } from "@mythxengine/types";
import { filterTools, toStructuredTool, toStructuredTools } from "../adapter.js";

const failure = new Error("failed after mutating");

const throwingTool = {
  name: "throws_after_mutating",
  description: "Mutates the session, then throws",
  inputSchema: z.object({ sessionId: z.string() }),
  handler: async (): Promise<unknown> => {
    throw failure;
  },
};

function context(discard: (id: string) => void): ToolContext {
  return { sessions: { discard } } as unknown as ToolContext;
}

describe("LangChain tool adapters", () => {
  it("toStructuredTool drops the session snapshot and rethrows", async () => {
    const discard = vi.fn();
    const tool = toStructuredTool(throwingTool as never, () => context(discard));

    await expect(tool.invoke({ sessionId: "s1" })).rejects.toBe(failure);
    expect(discard).toHaveBeenCalledWith("s1");
  });

  it("toStructuredTools drops the session snapshot and rethrows", async () => {
    const discard = vi.fn();
    const [tool] = toStructuredTools([throwingTool], () => context(discard));

    await expect(tool.invoke({ sessionId: "s1" })).rejects.toBe(failure);
    expect(discard).toHaveBeenCalledWith("s1");
  });

  describe("result serialization", () => {
    const stringResult = "Rolled 2d6+3: 11";
    const jsonLookingString = '{"total":11}';
    const objectResult = { expression: "2d6+3", total: 11, rolls: [4, 4], note: null };

    function returning(name: string, result: unknown) {
      return {
        name,
        description: `Returns ${name}`,
        inputSchema: z.object({ sessionId: z.string() }),
        handler: async (): Promise<unknown> => result,
      };
    }

    type Invokable = { invoke: (input: { sessionId: string }) => Promise<unknown> };

    // One entry per serialization call site in adapter.ts.
    const adapters: ReadonlyArray<{
      label: string;
      adapt: (tool: ReturnType<typeof returning>, ctx: ToolContext) => Invokable;
    }> = [
      {
        label: "toStructuredTool",
        adapt: (tool, ctx) => toStructuredTool(tool as never, () => ctx),
      },
      {
        label: "toStructuredTools",
        adapt: (tool, ctx) => toStructuredTools([tool], () => ctx)[0],
      },
    ];

    for (const { label, adapt } of adapters) {
      it(`${label} returns a string result verbatim, without JSON quotes`, async () => {
        const discard = vi.fn();
        const tool = adapt(returning("says_string", stringResult), context(discard));

        await expect(tool.invoke({ sessionId: "s1" })).resolves.toBe(stringResult);
        expect(discard).not.toHaveBeenCalled();
      });

      it(`${label} does not re-encode a string that is already JSON`, async () => {
        const tool = adapt(returning("says_json_string", jsonLookingString), context(vi.fn()));

        await expect(tool.invoke({ sessionId: "s1" })).resolves.toBe(jsonLookingString);
      });

      it(`${label} returns JSON.stringify of an object result`, async () => {
        const discard = vi.fn();
        const tool = adapt(returning("says_object", objectResult), context(discard));

        const output = await tool.invoke({ sessionId: "s1" });
        expect(output).toBe(JSON.stringify(objectResult));
        expect(JSON.parse(output as string)).toEqual(objectResult);
        expect(discard).not.toHaveBeenCalled();
      });
    }
  });

  describe("filterTools", () => {
    const handler = async (): Promise<unknown> => "ok";
    const tools = toStructuredTools(
      ["roll_dice", "roll_test", "attack"].map((name) => ({
        name,
        description: name,
        inputSchema: z.object({}),
        handler,
      })),
      () => context(vi.fn())
    );
    const names = (list: ReadonlyArray<{ name: string }>) => list.map((t) => t.name);

    it("includes only the allowed tools, in the source order", () => {
      expect(names(filterTools(tools, ["attack", "roll_dice"]))).toEqual(["roll_dice", "attack"]);
    });

    it("excludes every tool whose name is not allowed", () => {
      const kept = filterTools(tools, ["roll_test"]);
      expect(names(kept)).toEqual(["roll_test"]);
      expect(names(kept)).not.toContain("roll_dice");
      expect(names(kept)).not.toContain("attack");
      expect(filterTools(tools, [])).toEqual([]);
    });

    it("ignores an unknown name rather than throwing or inventing a tool", () => {
      expect(names(filterTools(tools, ["roll_dice", "no_such_tool"]))).toEqual(["roll_dice"]);
      expect(filterTools(tools, ["no_such_tool"])).toEqual([]);
    });

    it("returns the same tool instances, not copies", () => {
      expect(filterTools(tools, ["roll_test"])[0]).toBe(tools[1]);
    });
  });
});
