// Direct Bun host/child smoke, not a claim that Vitest itself runs under Bun.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CodexRpcClient } from "../codex-rpc.js";
import { readCodexPreflight, type CodexPreflightContext } from "../codex-preflight.js";

const expected: CodexPreflightContext = {
  version: "0.153.4",
  verification: {
    selection: {
      kind: "native",
      provider: "codex",
      runtimeId: "fixture",
      model: { kind: "provider-default" },
    },
    revision: "fixture-revision",
  },
};
const fixture = fileURLToPath(new URL("./preflight-fixture.mjs", import.meta.url));
for (const mode of [
  "normal",
  "signed-out",
  "unknown-requirement",
  "unknown-auth",
  "hold",
  "server-request",
  "final-config-server-request",
  "final-config-duplicate-response",
  "final-config-malformed-response",
  "final-auth-server-request",
  "final-auth-duplicate-response",
  "final-auth-malformed-response",
]) {
  const client = new CodexRpcClient({
    executable: process.execPath,
    args: [fixture, mode],
    cwd: fileURLToPath(new URL(".", import.meta.url)),
    env: {},
    lifetimeMs: 5000,
  });
  try {
    await client.initialize({ clientInfo: { name: "fixture", version: "0" }, capabilities: null });
    const controller = new AbortController();
    const pending = readCodexPreflight(client, {
      expected,
      current: () => expected,
      readAuth: !mode.startsWith("final-config-"),
      signal: controller.signal,
    });
    if (mode === "hold") {
      const rejection = assert.rejects(pending, { code: "aborted" });
      controller.abort();
      await rejection;
    } else if (mode === "unknown-auth" || mode === "server-request" || mode.startsWith("final-")) {
      await assert.rejects(pending, {
        code: mode.endsWith("server-request") ? "provider" : "protocol",
      });
    } else {
      const result = await pending;
      assert.equal(result.isolation, "unverified");
      assert.equal(result.policy, mode === "unknown-requirement" ? "blocked" : "unreviewed");
      assert.equal(
        result.auth.state,
        mode === "unknown-requirement"
          ? "not-checked"
          : mode === "signed-out"
            ? "signed-out"
            : "chatgpt"
      );
      assert.doesNotMatch(JSON.stringify(result), /FAKE_|ready|passed/);
    }
  } finally {
    await client.close();
  }
}
console.log("Codex preflight synthetic Bun smoke passed");
