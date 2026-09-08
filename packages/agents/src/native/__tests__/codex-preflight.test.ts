import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodexRpcClient } from "../codex-rpc.js";
import {
  readCodexPreflight,
  type CodexPreflightContext,
  type CodexPreflightOptions,
} from "../codex-preflight.js";

const expected: CodexPreflightContext = {
  version: "0.153.4",
  verification: {
    selection: {
      kind: "native",
      provider: "codex",
      runtimeId: "fixture",
      model: { kind: "provider-default" },
    },
    revision: "fixture-revision-1",
  },
};
const fixture = fileURLToPath(new URL("./preflight-fixture.mjs", import.meta.url));
const clients: CodexRpcClient[] = [];
async function setup(mode = "normal") {
  const client = new CodexRpcClient({
    executable: process.execPath,
    args: [fixture, mode],
    cwd: fileURLToPath(new URL(".", import.meta.url)),
    env: {},
    lifetimeMs: 20_000,
  });
  clients.push(client);
  await client.initialize({ clientInfo: { name: "fixture", version: "0" }, capabilities: null });
  const request = vi.spyOn(client, "request");
  const read = (options: Partial<CodexPreflightOptions> = {}) =>
    readCodexPreflight(client, { expected, current: () => expected, ...options });
  return { client, request, read };
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
  vi.useRealTimers();
});

describe.skipIf(process.platform === "win32")("Codex preflight observations", () => {
  it("defaults to config-only reads, discards private fields, and never certifies isolation", async () => {
    const { read, request } = await setup();
    const result = await read();
    expect(result).toEqual({
      context: expected,
      isolation: "unverified",
      configuration: {
        provider: "openai",
        approval: "never",
        sandbox: "read-only",
        webSearch: "disabled",
        sources: ["sessionFlags"],
      },
      policy: "unreviewed",
      blockers: [],
      auth: { state: "not-checked" },
    });
    expect(JSON.stringify(result)).not.toMatch(/FAKE_|ready|passed/);
    expect(request.mock.calls.map(([method, params]) => [method, params])).toEqual([
      ["config/read", { includeLayers: true }],
      ["configRequirements/read", {}],
    ]);
  });

  it.each([
    ["normal", "chatgpt", true],
    ["api-key", "api-key", true],
    ["signed-out", "signed-out", true],
    ["no-auth-provider", "signed-out", false],
    ["bedrock", "unsupported", true],
  ] as const)(
    "projects auth metadata safely (%s), without refreshing",
    async (mode, state, required) => {
      const { read, request } = await setup(mode);
      const result = await read({ readAuth: true });
      expect(result.auth).toEqual({ state, requiresOpenaiAuth: required });
      expect(result.isolation).toBe("unverified");
      expect(result.policy).toBe("unreviewed");
      expect(JSON.stringify(result)).not.toMatch(/FAKE_|ready|passed/);
      expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual([
        "account/read",
        { refreshToken: false },
      ]);
    }
  );

  it.each([
    ["managed", "managed-policy"],
    ["unknown-requirement", "managed-policy"],
    ["empty-requirement", "managed-policy"],
    ["managed-source", "managed-policy"],
    ["provider", "provider"],
    ["sandbox", "permissions"],
    ["approval", "permissions"],
    ["web", "web-search"],
    ["null-policy", "permissions"],
  ])("stops on unresolved/conflicting policy (%s) before auth", async (mode, blocker) => {
    const { read, client, request } = await setup(mode);
    const result = await read({ readAuth: true });
    expect(result.policy).toBe("blocked");
    expect(result.blockers).toContain(blocker);
    expect(result.auth).toEqual({ state: "not-checked" });
    expect(request.mock.calls).toHaveLength(2);
    expect(JSON.stringify(result)).not.toMatch(/FAKE_/);
    await client.closed;
    await expect(client.request("account/read", {})).rejects.toMatchObject({
      code: "configuration",
    });
  });

  it.each([
    "unknown-policy",
    "unknown-source",
    "layers-limit",
    "malformed-requirement",
    "unknown-auth",
    "malformed-account",
  ])("rejects malformed/unknown protocol without leaking raw details (%s)", async (mode) => {
    const { read, client } = await setup(mode);
    await expect(read({ readAuth: true })).rejects.toMatchObject({
      code: "protocol",
      message: "Native runtime failed: protocol",
    });
    await client.closed;
  });

  it.each(["version", "revision", "provider", "runtime", "model"])(
    "rejects changed host context before I/O (%s)",
    async (field) => {
      const { read, request } = await setup();
      const current = structuredClone(expected);
      if (field === "version") Object.assign(current, { version: "0.146.0" });
      if (field === "revision") current.verification.revision = "changed";
      if (field === "provider") current.verification.selection.provider = "claude-cli";
      if (field === "runtime") current.verification.selection.runtimeId = "changed";
      if (field === "model")
        current.verification.selection.model = { kind: "explicit", modelId: "changed" };
      await expect(read({ current: () => current })).rejects.toMatchObject({
        code: "configuration",
      });
      expect(request).not.toHaveBeenCalled();
    }
  );

  it.each(["config/read", "configRequirements/read", "account/read"])(
    "invalidates a result when identity changes while %s is pending",
    async (method) => {
      const { read, request, client } = await setup();
      let current = expected;
      const original = CodexRpcClient.prototype.request.bind(client);
      request.mockImplementation(async (...args) => {
        const result = await original(...args);
        if (args[0] === method)
          current = {
            ...expected,
            verification: { ...expected.verification, revision: "changed" },
          };
        return result;
      });
      await expect(read({ current: () => current, readAuth: true })).rejects.toMatchObject({
        code: "configuration",
      });
      expect(request.mock.calls.at(-1)?.[0]).toBe(method);
    }
  );

  it("snapshots auth authority instead of accepting an in-flight option mutation", async () => {
    const { client, request } = await setup();
    const options: CodexPreflightOptions = { expected, current: () => expected, readAuth: false };
    const original = CodexRpcClient.prototype.request.bind(client);
    request.mockImplementation(async (...args) => {
      options.readAuth = true;
      return original(...args);
    });
    expect((await readCodexPreflight(client, options)).auth).toEqual({ state: "not-checked" });
    expect(request.mock.calls).toHaveLength(2);
  });

  it("rejects a stale schema version even if both host snapshots agree", async () => {
    const { read, request } = await setup();
    const old = structuredClone(expected);
    Object.assign(old, { version: "0.146.0" });
    await expect(read({ expected: old, current: () => old })).rejects.toMatchObject({
      code: "configuration",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("contains host callback failures without retaining the cause", async () => {
    const { read, request } = await setup();
    await expect(
      read({
        current: () => {
          throw new Error("FAKE_SECRET");
        },
      })
    ).rejects.toMatchObject({
      message: "Native runtime failed: protocol",
    });
    expect(request).not.toHaveBeenCalled();
  });

  it("does not answer credential refresh requests from the server", async () => {
    const { read, client } = await setup("server-request");
    await expect(read()).rejects.toMatchObject({ code: "provider" });
    await client.closed;
  });

  it.each([
    ["final-config-server-request", false, "provider"],
    ["final-config-duplicate-response", false, "protocol"],
    ["final-config-malformed-response", false, "protocol"],
    ["final-auth-server-request", true, "provider"],
    ["final-auth-duplicate-response", true, "protocol"],
    ["final-auth-malformed-response", true, "protocol"],
  ] as const)(
    "rejects final success followed by protocol failure in the same stdout chunk (%s)",
    async (mode, readAuth, code) => {
      const { read, client } = await setup(mode);
      await expect(read({ readAuth })).rejects.toMatchObject({
        code,
        message: `Native runtime failed: ${code}`,
      });
      await client.closed;
      expect(() => client.assertReady()).toThrow(`Native runtime failed: ${code}`);
    }
  );

  it("checks connection health before issuing a preflight request", async () => {
    const { read, client, request } = await setup();
    await client.close();
    await expect(read()).rejects.toMatchObject({ code: "aborted" });
    expect(request).not.toHaveBeenCalled();
  });

  it("honors pre-abort before any request", async () => {
    const { read, request } = await setup();
    const controller = new AbortController();
    controller.abort();
    await expect(read({ signal: controller.signal })).rejects.toMatchObject({ code: "aborted" });
    expect(request).not.toHaveBeenCalled();
  });

  it("aborts an in-flight read and closes the child", async () => {
    const { read, client } = await setup("hold");
    const controller = new AbortController();
    const pending = read({ signal: controller.signal });
    const rejection = expect(pending).rejects.toMatchObject({ code: "aborted" });
    controller.abort();
    await rejection;
    await client.closed;
  });

  it("bounds request time and closes the child", async () => {
    const { read, client } = await setup("hold");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const pending = read();
    const rejection = expect(pending).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(5001);
    await rejection;
    vi.useRealTimers();
    await client.closed;
  });
});
