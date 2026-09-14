// Direct Node/Bun synthetic integration; no Next/Tauri/provider startup.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { PassThrough } from "node:stream";
import { createNativeControlClient } from "../../../lib/native-control";
import { createNativeControlHost } from "../control-host";
import { NATIVE_START_PREFIX, publishNativeReadiness, readNativeBootstrap } from "../bootstrap";
import { resolveServerBinding } from "../request-guard";

async function main() {
  const input = new PassThrough();
  const output = new PassThrough();
  const frame = {
    mode: "dev",
    nonce: "a".repeat(64),
    capability: "c".repeat(43),
    launchId: "l".repeat(32),
    pairingCode: "p".repeat(43),
  };
  const pending = readNativeBootstrap("dev", input);
  input.write(NATIVE_START_PREFIX + JSON.stringify(frame) + "\n");
  const bootstrap = await pending;
  let host: ReturnType<typeof createNativeControlHost>;
  const server = createServer(async (req, res) => {
    if (!(await host.handle(req, res))) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert(address && typeof address !== "string");
    const binding = resolveServerBinding({ HOSTNAME: "127.0.0.1", PORT: String(address.port) });
    host = createNativeControlHost(binding, bootstrap);
    host.activate();
    publishNativeReadiness(bootstrap, server, output, process.pid);
    const proof = output.read().toString();
    assert.equal(proof, `MYTHX_NATIVE_READY_V2 ${frame.nonce} ${process.pid} ${address.port}\n`);
    assert(!proof.includes(frame.capability) && !proof.includes(frame.pairingCode));
    const fetcher: typeof fetch = (url, init) => {
      const headers = new Headers(init?.headers);
      headers.set("Origin", binding.nativeOrigin!);
      return fetch(new URL(String(url), binding.nativeOrigin!), { ...init, headers });
    };
    const client = createNativeControlClient(fetcher);
    await assert.rejects(client.status());
    assert.deepEqual(await client.pair(frame.pairingCode), {
      launchId: frame.launchId,
      nativeExecution: "disabled",
      runtimes: [],
    });
    assert.deepEqual(await client.status(), {
      launchId: frame.launchId,
      nativeExecution: "disabled",
      runtimes: [],
    });
    await assert.rejects(createNativeControlClient(fetcher).pair(frame.pairingCode));
    input.end();
    await new Promise<void>((resolve) =>
      bootstrap!.signal.addEventListener("abort", () => resolve(), { once: true })
    );
    await assert.rejects(client.status());
    console.log(
      "Native control synthetic smoke passed: private V2 readiness, one-use pairing, capability status, lifetime EOF revocation"
    );
  } finally {
    input.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
void main().catch(() => {
  console.error("Native control synthetic smoke failed");
  process.exitCode = 1;
});
