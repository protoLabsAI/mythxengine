// Run directly with Bun, not through Vitest. Both host and fixture child use Bun.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CodexRpcClient } from "../codex-rpc.js";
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
for (const mode of ["normal", "early-first", "hold"]) {
  const peer = new CodexRpcClient({ ...base, args: [fixture, mode] });
  const session = new CodexRpcSession(peer);
  try {
    await peer.initialize(init);
    await session.startThread({});
    const methods: string[] = [];
    const handle = await session.startTurn(
      { input: [{ type: "text", text: "旅" }] },
      {
        onNotification: (event) => {
          methods.push(event.method);
        },
      }
    );
    assert.deepEqual(mode === "hold" ? await handle.interrupt() : await handle.completed, {
      status: mode === "hold" ? "interrupted" : "completed",
    });
    assert.equal(methods[0], "turn/started");
    assert.equal(methods.at(-1), "turn/completed");
  } finally {
    await peer.close();
  }
}
for (const mode of ["unknown", "timeout", "abort"]) {
  const peer = new CodexRpcClient({ ...base, args: [fixture, "normal"] });
  try {
    await peer.initialize(init);
    const controller = new AbortController();
    const request =
      mode === "unknown"
        ? peer.request("fixture/server", {})
        : peer.request("fixture/hold", {}, { signal: controller.signal, timeoutMs: 50 });
    const rejected = assert.rejects(request, {
      code: mode === "unknown" ? "provider" : mode === "abort" ? "aborted" : "timeout",
    });
    if (mode === "abort") controller.abort();
    await rejected;
  } finally {
    await peer.close();
  }
}
const records: unknown[] = [];
const transport = new JsonlRpcProcess(
  { ...base, args: [fixture, "slow-reader"] },
  (record) => {
    records.push(record);
  },
  () => {}
);
try {
  await Promise.all([0, 1, 2].map((index) => transport.send({ index, data: "x".repeat(600_000) })));
  const deadline = Date.now() + 2000;
  while (records.length < 3 && Date.now() < deadline)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(records, [{ index: 0 }, { index: 1 }, { index: 2 }]);
} finally {
  transport.stop();
  await transport.closed;
}
console.log(
  "Codex RPC Bun smoke passed: handshake, early events, Unicode, interrupt, denial, timeout, abort, backpressure"
);
