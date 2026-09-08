import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodexRpcClient, type CodexRpcOptions } from "../codex-rpc.js";
import { CodexRpcSession } from "../codex-session.js";
import { JsonlRpcProcess } from "../rpc-process.js";

const fixture = fileURLToPath(new URL("./rpc-fixture.mjs", import.meta.url));
const base = {
  executable: process.execPath,
  cwd: fileURLToPath(new URL(".", import.meta.url)),
  env: {},
  lifetimeMs: 5000,
  requestTimeoutMs: 1000,
};
const init = { clientInfo: { name: "mythx-fixture", version: "0" }, capabilities: null };
const clients: CodexRpcClient[] = [];
function rejectingCallableThenable() {
  return Object.assign(() => {}, {
    then: (_resolve: (value: unknown) => void, reject: (error: unknown) => void) =>
      reject(new Error("FAKE_SECRET")),
  });
}
function client(mode = "normal", options: Partial<CodexRpcOptions> = {}) {
  const result = new CodexRpcClient({ ...base, args: [fixture, mode], ...options });
  clients.push(result);
  return result;
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((peer) => peer.close()));
});

describe.skipIf(process.platform === "win32")("persistent Codex RPC", () => {
  it("requires exactly one handshake, waits for initialized write, and strips private init fields", async () => {
    const peer = client();
    expect(() => peer.assertReady()).toThrow("configuration");
    await expect(peer.request("fixture/echo", {})).rejects.toThrow("configuration");
    const result = await peer.initialize(init);
    expect(() => peer.assertReady()).not.toThrow();
    expect(result).toEqual({ userAgent: "fixture", platformFamily: "unix", platformOs: "fixture" });
    await expect(peer.initialize(init)).rejects.toThrow("configuration");
    await expect(peer.request("initialize", {})).rejects.toThrow("configuration");
    await expect(peer.request("fixture/echo", { ok: true })).resolves.toEqual({ ok: true });
  });

  it("correlates out-of-order responses without mixing request results", async () => {
    const peer = client();
    await peer.initialize(init);
    await expect(
      Promise.all([
        peer.request("fixture/defer", { n: 1 }),
        peer.request("fixture/defer", { n: 2 }),
      ])
    ).resolves.toEqual([{ n: 1 }, { n: 2 }]);
  });

  it("keeps server request IDs separate from client responses, including string/numeric collisions", async () => {
    const observed: unknown[] = [];
    const handler = vi.fn(async () => ({ hostResult: true }));
    const peer = client("normal", { serverRequests: new Map([["fixture/tool", handler]]) });
    peer.listen(
      (event) => {
        if (event.method === "fixture/serverReply") observed.push(event.params);
      },
      () => {}
    );
    await peer.initialize(init);
    await expect(peer.request("fixture/server", { stringId: true })).resolves.toEqual({
      clientResponse: true,
    });
    await expect.poll(() => observed.length).toBe(2);
    expect(observed).toEqual([
      { id: 2, result: { hostResult: true } },
      { id: "2", result: { hostResult: true } },
    ]);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it("rejects duplicate server request IDs before their queued handlers can run", async () => {
    const handler = vi.fn(async () => ({}));
    const peer = client("normal", { serverRequests: new Map([["fixture/tool", handler]]) });
    await peer.initialize(init);
    await expect(peer.request("fixture/server", { duplicate: true })).rejects.toThrow("protocol");
    await peer.closed;
    expect(handler).not.toHaveBeenCalled();
  });

  it("fails closed on unknown server requests and never implicitly approves them", async () => {
    const peer = client();
    await peer.initialize(init);
    await expect(
      peer.request("fixture/server", { method: "item/commandExecution/requestApproval" })
    ).rejects.toThrow("provider");
    await peer.closed;
    await expect(peer.request("fixture/echo", {})).rejects.toThrow("provider");
  });

  it("bounds concurrently admitted server handlers", async () => {
    const peer = client("normal", {
      maxServerRequests: 1,
      serverRequests: new Map([["fixture/tool", async () => ({})]]),
    });
    await peer.initialize(init);
    await expect(peer.request("fixture/server", { overflow: true })).rejects.toThrow(
      "output_limit"
    );
  });

  it.each([undefined, () => {}, { toJSON: () => undefined }, 1n])(
    "rejects unrepresentable host results without emitting an invalid result envelope (case %#)",
    async (result) => {
      const peer = client("normal", {
        serverRequests: new Map([["fixture/tool", async () => result]]),
      });
      const failed = vi.fn();
      peer.listen(() => {}, failed);
      await peer.initialize(init);
      await peer.request("fixture/server", {});
      await peer.closed;
      expect(failed).toHaveBeenCalledWith(expect.objectContaining({ code: "provider" }));
    }
  );

  it("retains host-task ownership after process closure until ignored cancellation settles", async () => {
    let release!: () => void;
    let started!: () => void;
    const active = new Promise<void>((resolve) => {
      started = resolve;
    });
    let signal: AbortSignal | undefined;
    const peer = client("normal", {
      serverRequests: new Map([
        [
          "fixture/tool",
          async (_request, abort) => {
            signal = abort;
            started();
            await new Promise<void>((resolve) => {
              release = resolve;
            });
            return {};
          },
        ],
      ]),
    });
    await peer.initialize(init);
    await peer.request("fixture/server", {});
    await active;
    let closed = false;
    const closing = peer.close().then(() => {
      closed = true;
    });
    try {
      await new Promise((resolve) => setTimeout(resolve, 250));
      expect(signal?.aborted).toBe(true);
      expect(closed).toBe(false);
    } finally {
      release();
    }
    await closing;
    expect(closed).toBe(true);
  });

  it("bounds pending requests while allowing an admitted request to finish or be cancelled", async () => {
    const peer = client("normal", { maxPendingRequests: 1 });
    await peer.initialize(init);
    const controller = new AbortController();
    const active = peer.request("fixture/hold", {}, { signal: controller.signal });
    const rejected = expect(active).rejects.toThrow("aborted");
    await expect(peer.request("fixture/echo", {})).rejects.toThrow("output_limit");
    controller.abort();
    await rejected;
  });

  it("aborts the whole connection on request timeout; never retries or replays", async () => {
    const peer = client();
    await peer.initialize(init);
    await expect(peer.request("fixture/hold", {}, { timeoutMs: 25 })).rejects.toThrow("timeout");
    await peer.closed;
    await expect(peer.request("fixture/echo", {})).rejects.toThrow("timeout");
  });

  it("does not transmit already-aborted requests", async () => {
    const peer = client();
    await peer.initialize(init);
    await expect(peer.request("fixture/echo", {}, { signal: AbortSignal.abort() })).rejects.toThrow(
      "aborted"
    );
    await expect(peer.request("fixture/echo", { stillOpen: true })).resolves.toEqual({
      stillOpen: true,
    });
  });

  it("never exposes provider error diagnostics", async () => {
    const peer = client();
    await peer.initialize(init);
    await expect(peer.request("fixture/error", {})).rejects.toThrow(
      "Native runtime failed: provider"
    );
  });

  it.each([false, true])(
    "contains failure-observer exceptions and rejections (async=%s)",
    async (asyncObserver) => {
      const peer = client();
      peer.listen(
        () => {},
        () => {
          if (asyncObserver) return Promise.reject(new Error("FAKE_SECRET"));
          throw new Error("FAKE_SECRET");
        }
      );
      await peer.initialize(init);
      await expect(peer.request("fixture/bad-response", { type: "malformed" })).rejects.toThrow(
        "protocol"
      );
      await expect(peer.closed).resolves.toBeUndefined();
    }
  );

  it("rejects callable thenables from notification observers without unhandled rejection", async () => {
    const peer = client();
    peer.listen(
      () => rejectingCallableThenable(),
      () => {}
    );
    await peer.initialize(init);
    await expect(peer.request("thread/start", {})).rejects.toThrow("configuration");
    await peer.closed;
  });

  it.each([
    ["malformed", "protocol"],
    ["truncated", "incomplete"],
    ["unknown-id", "protocol"],
    ["string-id", "protocol"],
    ["both", "protocol"],
    ["missing", "protocol"],
    ["stderr", "output_limit"],
    ["stdout", "output_limit"],
    ["crash", "process"],
    ["descendant", "process"],
  ])("fails and tears down on %s", async (type, code) => {
    const peer = client("normal", { maxOutputBytes: 1024 });
    await peer.initialize(init);
    await expect(peer.request("fixture/bad-response", { type })).rejects.toThrow(code);
    await peer.closed;
  });

  it("poisons the connection on duplicate responses even after the original promise settles", async () => {
    const peer = client();
    await peer.initialize(init);
    await peer.request("fixture/bad-response", { type: "duplicate" });
    await peer.closed;
    await expect(peer.request("fixture/echo", {})).rejects.toThrow("protocol");
  });

  it("serializes writes under real pipe backpressure", async () => {
    const records: unknown[] = [];
    const process = new JsonlRpcProcess(
      { ...base, args: [fixture, "slow-reader"] },
      (record) => {
        records.push(record);
      },
      () => {}
    );
    try {
      await Promise.all(
        [0, 1, 2].map((index) => process.send({ index, data: "x".repeat(600_000) }))
      );
      await expect.poll(() => records.length).toBe(3);
      expect(records).toEqual([{ index: 0 }, { index: 1 }, { index: 2 }]);
    } finally {
      process.stop();
      await process.closed;
    }
  });

  it("bounds queued and in-flight write bytes when the child never reads", async () => {
    const process = new JsonlRpcProcess(
      { ...base, args: [fixture, "unread"], maxQueuedBytes: 1024 * 1024 },
      () => {},
      () => {}
    );
    const writes = [
      process.send({ data: "x".repeat(600_000) }),
      process.send({ data: "y".repeat(600_000) }),
    ];
    const results = await Promise.allSettled(writes);
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    await process.closed;
  });
});

describe.skipIf(process.platform === "win32")("Codex thread and turn lifecycle", () => {
  it.each([
    "normal",
    "early-first",
    "foreign-thread",
    "unknown-notification",
    "late-informational",
    "late-unknown",
  ])(
    "captures whole turns in one wire batch (%s) without waiting too late to subscribe",
    async (mode) => {
      const peer = client(mode);
      const session = new CodexRpcSession(peer);
      await peer.initialize(init);
      await expect(session.startThread({})).resolves.toEqual({
        threadId: "thread",
        model: "fixture-default",
      });
      for (let n = 1; n <= 2; n++) {
        const observed: string[] = [];
        const handle = await session.startTurn(
          { input: [{ type: "text", text: "fixture" }] },
          {
            onNotification: (event) => {
              observed.push(event.method);
            },
          }
        );
        expect(handle.turnId).toBe(`turn-${n}`);
        await expect(handle.completed).resolves.toEqual({ status: "completed" });
        expect(observed).toEqual([
          "turn/started",
          "item/agentMessage/delta",
          "item/completed",
          "turn/completed",
        ]);
      }
    }
  );

  it.each([
    ["wrong-turn", "protocol"],
    ["duplicate-terminal", "protocol"],
    ["early-flood", "output_limit"],
  ])("rejects %s before exposing early completion", async (mode, code) => {
    const peer = client(mode);
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    await expect(session.startTurn({ input: [] })).rejects.toThrow(code);
    await peer.closed;
  });

  it("keeps failed terminal status distinct from successful game output", async () => {
    const peer = client("failed-turn");
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    const handle = await session.startTurn({ input: [] });
    await expect(handle.completed).resolves.toEqual({ status: "failed" });
  });

  it("interrupts a live turn, waits for terminal notification, and permits a later turn", async () => {
    const peer = client("hold");
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    const handle = await session.startTurn({ input: [] });
    await expect(session.startTurn({ input: [] })).rejects.toThrow("configuration");
    await expect(handle.interrupt()).resolves.toEqual({ status: "interrupted" });
    await expect(handle.interrupt()).resolves.toEqual({ status: "interrupted" });
    const next = await session.startTurn({ input: [] });
    await expect(next.interrupt()).resolves.toEqual({ status: "interrupted" });
  });

  it("repeated interrupt waits for the original acknowledgement even when terminal arrives first", async () => {
    const peer = client("interrupt-terminal-first");
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    const handle = await session.startTurn({ input: [] });
    const first = handle.interrupt();
    await expect(handle.completed).resolves.toEqual({ status: "interrupted" });
    const second = handle.interrupt();
    expect(second).toBe(first);
    let acknowledged = false;
    void first.then(() => {
      acknowledged = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(acknowledged).toBe(false);
    await expect(second).resolves.toEqual({ status: "interrupted" });
    expect(acknowledged).toBe(true);
  });

  it.each(["abort", "timeout"])(
    "requires terminal evidence after start acknowledgement (%s)",
    async (mode) => {
      const peer = client("hold");
      const session = new CodexRpcSession(peer);
      await peer.initialize(init);
      await session.startThread({});
      const controller = new AbortController();
      const handle = await session.startTurn(
        { input: [] },
        { signal: controller.signal, timeoutMs: mode === "timeout" ? 50 : 1000 }
      );
      const rejected = expect(handle.completed).rejects.toThrow(
        mode === "abort" ? "aborted" : "timeout"
      );
      if (mode === "abort") controller.abort();
      await rejected;
      await peer.closed;
    }
  );

  it("rejects throwing and async consumers without leaking their errors", async () => {
    const peer = client();
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    await expect(
      session.startTurn(
        { input: [] },
        {
          onNotification: async () => {
            throw new Error("FAKE_SECRET");
          },
        }
      )
    ).rejects.toThrow("configuration");
  });

  it("rejects callable thenables from turn consumers without unhandled rejection", async () => {
    const peer = client();
    const session = new CodexRpcSession(peer);
    await peer.initialize(init);
    await session.startThread({});
    await expect(
      session.startTurn({ input: [] }, { onNotification: () => rejectingCallableThenable() })
    ).rejects.toThrow("configuration");
    await peer.closed;
  });
});
