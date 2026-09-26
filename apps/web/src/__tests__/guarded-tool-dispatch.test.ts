import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineSharedTool, nullEventBus, type ToolContext } from "@mythxengine/types";
import { dispatchSharedTool, type DispatchableSharedTool } from "../lib/guarded-tool-dispatch";
import { toAISDKTools } from "../lib/tool-adapter";

function context(sessionId?: string): ToolContext {
  return {
    sessionId,
    sessions: {
      get: vi.fn().mockResolvedValue(null),
      getOrCreate: vi.fn().mockRejectedValue(new Error("not used")),
      create: vi.fn().mockResolvedValue(undefined),
      save: vi.fn().mockResolvedValue(undefined),
      mutate: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(undefined),
      list: vi.fn().mockResolvedValue([]),
      invalidate: vi.fn(),
      discard: vi.fn(),
    },
    worldPacks: {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
      create: vi.fn(),
      replaceIfUnchanged: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
      list: vi.fn().mockResolvedValue([]),
    },
    getRules: vi.fn().mockResolvedValue({ rules: {} }),
    eventBus: nullEventBus,
  };
}

function fixture() {
  const calls: string[] = [];
  const inputSchema = z
    .object({ sessionId: z.string(), amount: z.coerce.number().default(1) })
    .transform((input) => {
      calls.push("schema");
      return input;
    });
  type Input = z.output<typeof inputSchema>;
  const handlerResult = { applied: 2 };
  const definition = defineSharedTool({
    name: "apply_amount",
    description: "Fixture tool",
    inputSchema,
    gate: vi.fn((_input: Input, _ctx: ToolContext) => {
      calls.push("gate");
      return { allow: true } as const;
    }),
    preTool: vi.fn((_input: Input, _ctx: ToolContext) => {
      calls.push("preTool");
    }),
    handler: vi.fn(async (_input: Input, _ctx: ToolContext) => {
      calls.push("handler");
      return handlerResult;
    }),
    postTool: vi.fn((_input: Input, result: typeof handlerResult, _ctx: ToolContext) => {
      calls.push("postTool");
      return { applied: result.applied + 1 };
    }),
  });
  return { definition, calls, handlerResult };
}

type Execute = (
  definition: DispatchableSharedTool,
  input: unknown,
  ctx: ToolContext
) => Promise<unknown>;

const throughAISDK: Execute = async (definition, input, ctx) => {
  const execute = toAISDKTools([definition], ctx)[definition.name]?.execute;
  if (!execute) throw new Error("Expected executable AI SDK tool");
  return execute(input, { toolCallId: "fixture-call", messages: [] });
};

afterEach(() => vi.restoreAllMocks());

// Identical expectations cover the extracted seam and the actual existing
// transport adapter, without mocking AI SDK tool() or model/network calls.
describe.each<[string, Execute]>([
  ["direct shared dispatcher", dispatchSharedTool],
  ["AI SDK adapter", throughAISDK],
])("guarded lifecycle through %s", (_name, execute) => {
  it("overrides the host session before parsing and runs each lifecycle stage once in order", async () => {
    const { definition, calls, handlerResult } = fixture();
    const ctx = context("host-session");
    const input = { sessionId: "model-session", amount: "2", extra: "discarded" };

    await expect(execute(definition, input, ctx)).resolves.toEqual({ applied: 3 });
    expect(input.sessionId).toBe("host-session");
    expect(calls).toEqual(["schema", "gate", "preTool", "handler", "postTool"]);
    const parsed = { sessionId: "host-session", amount: 2 };
    expect(definition.gate).toHaveBeenCalledWith(parsed, ctx);
    expect(definition.preTool).toHaveBeenCalledWith(parsed, ctx);
    expect(definition.handler).toHaveBeenCalledWith(parsed, ctx);
    expect(definition.postTool).toHaveBeenCalledWith(parsed, handlerResult, ctx);
    expect(vi.mocked(definition.gate)?.mock.calls[0]?.[1]).toBe(ctx);
    expect(vi.mocked(definition.preTool)?.mock.calls[0]?.[1]).toBe(ctx);
    expect(vi.mocked(definition.handler).mock.calls[0]?.[1]).toBe(ctx);
    expect(vi.mocked(definition.postTool)?.mock.calls[0]?.[2]).toBe(ctx);
  });

  it("fills an omitted session and honors schema defaults", async () => {
    const { definition } = fixture();
    const ctx = context("host-session");
    await execute(definition, {}, ctx);
    expect(definition.handler).toHaveBeenCalledWith({ sessionId: "host-session", amount: 1 }, ctx);
  });

  it("retains the caller session when the context has no active session", async () => {
    const { definition } = fixture();
    const ctx = context();
    await execute(definition, { sessionId: "caller-session" }, ctx);
    expect(definition.handler).toHaveBeenCalledWith(
      { sessionId: "caller-session", amount: 1 },
      ctx
    );
  });

  it("strips an injected session for object schemas without sessionId", async () => {
    const handler = vi.fn(async (input: { value: number }) => input);
    const definition = defineSharedTool({
      name: "unscoped",
      description: "Unscoped tool",
      inputSchema: z.object({ value: z.number() }),
      handler,
    });
    await expect(execute(definition, { value: 1 }, context("host-session"))).resolves.toEqual({
      value: 1,
    });
  });

  it.each([null, undefined, "invalid", [], { amount: "not-a-number" }])(
    "lets validation failures reject before gates or effects: %j",
    async (input) => {
      const { definition, calls } = fixture();
      await expect(execute(definition, input, context("host-session"))).rejects.toBeInstanceOf(
        z.ZodError
      );
      expect(calls).toEqual([]);
    }
  );

  it("returns a gate denial verbatim without invoking hooks or handler", async () => {
    const { definition, calls } = fixture();
    const reason = "Load skill first\n" + "x".repeat(250);
    await expect(
      execute(
        { ...definition, gate: () => ({ allow: false, reason }) },
        {},
        context("host-session")
      )
    ).resolves.toEqual({ status: "denied", reason });
    expect(calls).toEqual(["schema"]);
  });

  it.each([false, true])(
    "propagates gate errors (async=%s) before side effects",
    async (asyncGate) => {
      const { definition, calls } = fixture();
      const failure = new Error("gate unavailable");
      const gate = () => {
        if (asyncGate) return Promise.reject(failure);
        throw failure;
      };
      await expect(execute({ ...definition, gate }, {}, context("host-session"))).rejects.toBe(
        failure
      );
      expect(calls).toEqual(["schema"]);
    }
  );

  it.each([false, true])("continues after a pre-hook failure (async=%s)", async (asyncHook) => {
    const { definition, calls } = fixture();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const preTool = () => {
      if (asyncHook) return Promise.reject(new Error("observer unavailable"));
      throw new Error("observer unavailable");
    };
    await expect(execute({ ...definition, preTool }, {}, context("host-session"))).resolves.toEqual(
      { applied: 3 }
    );
    expect(calls).toEqual(["schema", "gate", "handler", "postTool"]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it.each([false, true])(
    "returns the original result after a post-hook failure (async=%s)",
    async (asyncHook) => {
      const { definition, calls, handlerResult } = fixture();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const postTool = () => {
        if (asyncHook) return Promise.reject(new Error("transform unavailable"));
        throw new Error("transform unavailable");
      };
      await expect(execute({ ...definition, postTool }, {}, context("host-session"))).resolves.toBe(
        handlerResult
      );
      expect(calls).toEqual(["schema", "gate", "preTool", "handler"]);
    }
  );

  it.each([
    [null, "null"],
    [undefined, "undefined"],
    ["hook failed", "hook failed"],
    [
      {
        toString: () => {
          throw new Error("cannot stringify");
        },
      },
      "Unprintable thrown value",
    ],
  ])(
    "swallows non-Error hook failures without logging throwing (case %#)",
    async (failure, message) => {
      const { definition, handlerResult } = fixture();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const preTool = () => {
        throw failure;
      };
      const postTool = async () => {
        throw failure;
      };
      await expect(
        execute({ ...definition, preTool, postTool }, {}, context("host-session"))
      ).resolves.toBe(handlerResult);
      expect(warn).toHaveBeenNthCalledWith(
        1,
        `[tool-adapter] preTool hook for "apply_amount" threw; continuing. Error: ${message}`
      );
      expect(warn).toHaveBeenNthCalledWith(
        2,
        `[tool-adapter] postTool hook for "apply_amount" threw; returning original handler result. Error: ${message}`
      );
    }
  );

  it.each([
    new Error("  Session missing\n\tTry a valid ID  "),
    "  Session missing\n\tTry a valid ID  ",
  ])(
    "converts handler throws to a whitespace-normalized denial and skips postTool",
    async (failure) => {
      const { definition, calls } = fixture();
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const handler = async () => {
        throw failure;
      };
      await expect(
        execute({ ...definition, handler }, {}, context("host-session"))
      ).resolves.toEqual({ status: "denied", reason: "Session missing Try a valid ID" });
      expect(calls).toEqual(["schema", "gate", "preTool"]);
    }
  );

  it.each([199, 200, 201, 1000])(
    "caps handler diagnostics at 200 characters (input=%s)",
    async (length) => {
      const { definition } = fixture();
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const message = "x".repeat(length);
      const handler = async () => {
        throw new Error(message);
      };
      await expect(
        execute({ ...definition, handler }, {}, context("host-session"))
      ).resolves.toEqual({
        status: "denied",
        reason: length > 200 ? "x".repeat(199) + "…" : message,
      });
      expect(warn).toHaveBeenCalledWith(
        `[tool-adapter] handler for "apply_amount" threw: ${message}`
      );
    }
  );

  it("drops the session snapshot when the handler throws (#828)", async () => {
    const { definition } = fixture();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ctx = context("host-session");
    const handler = vi.fn(async () => {
      throw new Error("mutated the session, then failed");
    });

    await expect(execute({ ...definition, handler }, {}, ctx)).resolves.toMatchObject({
      status: "denied",
    });
    expect(ctx.sessions.discard).toHaveBeenCalledWith("host-session");
    warn.mockRestore();
  });

  it("keeps the handler's denial when dropping the snapshot itself fails", async () => {
    const { definition } = fixture();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const ctx = context("host-session");
    vi.mocked(ctx.sessions.discard).mockImplementation(() => {
      throw new Error("discard unavailable");
    });
    const handler = vi.fn(async () => {
      throw new Error("the real failure");
    });

    await expect(execute({ ...definition, handler }, {}, ctx)).resolves.toEqual({
      status: "denied",
      reason: "the real failure",
    });
    warn.mockRestore();
  });

  it("returns the handler result without optional lifecycle hooks", async () => {
    const { definition, handlerResult, calls } = fixture();
    const { gate: _gate, preTool: _pre, postTool: _post, ...plain } = definition;
    await expect(execute(plain, {}, context("host-session"))).resolves.toBe(handlerResult);
    expect(calls).toEqual(["schema", "handler"]);
  });

  it("preserves an explicit undefined post-transform result", async () => {
    const { definition } = fixture();
    await expect(
      execute({ ...definition, postTool: () => undefined }, {}, context("host-session"))
    ).resolves.toBeUndefined();
  });
});

it("keeps the original schema and description on the AI SDK tool", () => {
  const { definition } = fixture();
  const adapted = toAISDKTools([definition], context());
  expect(Object.keys(adapted)).toEqual([definition.name]);
  expect(adapted[definition.name]?.inputSchema).toBe(definition.inputSchema);
  expect(adapted[definition.name]?.description).toBe(definition.description);
});
