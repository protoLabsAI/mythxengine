import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage, type OutgoingHttpHeaders } from "node:http";
import { once } from "node:events";
import { connect, type Socket } from "node:net";
import {
  createNativeCapability,
  createNativeRequestGuard,
  NativeRequestError,
  rejectNativeUpgrade,
  resolveServerBinding,
  sendNativeFailure,
} from "../request-guard";

/** Real loopback HTTP, synthetic capability/body only; never starts Next or a CLI. */
export async function runGuardFixture(): Promise<void> {
  const capability = createNativeCapability();
  let guard: ReturnType<typeof createNativeRequestGuard>;
  let disconnectClient: Socket | undefined;
  let onDisconnectFailure: ((req: IncomingMessage, error: unknown) => void) | undefined;
  const server = createServer(async (req, res) => {
    try {
      const pending = guard.readJson(req, { maxBytes: 64, timeoutMs: 50 });
      if (req.url === "/api/native/disconnect") req.once("data", () => disconnectClient?.destroy());
      const body = await pending;
      res.writeHead(200, { "Cache-Control": "no-store", "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    } catch (error) {
      if (req.url === "/api/native/disconnect") onDisconnectFailure?.(req, error);
      sendNativeFailure(
        res,
        error instanceof NativeRequestError ? error : new NativeRequestError("native_bad_request")
      );
    }
  });
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.on("upgrade", (req, socket) => {
    if (!rejectNativeUpgrade(req, socket)) socket.destroy();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  const port = address.port;
  const binding = resolveServerBinding({ HOSTNAME: "127.0.0.1", PORT: String(port) });
  guard = createNativeRequestGuard(binding, capability);
  const headers: OutgoingHttpHeaders = {
    Host: `127.0.0.1:${port}`,
    Origin: binding.nativeOrigin!,
    "Content-Type": "application/json",
    "x-mythx-native-capability": capability,
  };
  let requestNumber = 0;
  async function sendRaw(raw: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const socket = connect(port, "127.0.0.1");
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error("Raw HTTP fixture deadline"));
      }, 2_000);
      socket.on("connect", () => {
        socket.write(raw);
      });
      socket.once("data", (data: Buffer) => {
        clearTimeout(timer);
        socket.destroy();
        resolve(Number(data.toString().split(" ")[1]));
      });
      socket.once("close", () => {
        clearTimeout(timer);
        resolve(0);
      });
      socket.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
  }
  function sendPartial(declaredLength?: number): Promise<number> {
    const framing =
      declaredLength === undefined
        ? "Transfer-Encoding: chunked"
        : `Content-Length: ${declaredLength}`;
    return sendRaw(
      `POST /api/native/status HTTP/1.1\r\nHost: ${headers.Host}\r\nOrigin: ${binding.nativeOrigin}\r\nContent-Type: application/json\r\nx-mythx-native-capability: ${capability}\r\n${framing}\r\nConnection: close\r\n\r\n${declaredLength === undefined ? "1\r\n{\r\n" : "{"}`
    );
  }
  async function send(
    options: {
      headers?: OutgoingHttpHeaders;
      method?: string;
      path?: string;
      body?: string | Buffer;
    } = {}
  ) {
    return new Promise<{ status: number; body: string; headers: OutgoingHttpHeaders }>(
      (resolve, reject) => {
        const number = ++requestNumber;
        const deadline = setTimeout(() => {
          reject(new Error(`Fixture request ${number} exceeded wall-clock deadline`));
          req.destroy();
        }, 2_000);
        const req = request(
          {
            hostname: "127.0.0.1",
            port,
            path: options.path ?? "/api/native/status",
            method: options.method ?? "POST",
            headers: Object.fromEntries(
              Object.entries({ ...headers, ...options.headers }).filter(
                ([, value]) => value !== undefined
              )
            ),
            agent: false,
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on("data", (chunk: Buffer) => chunks.push(chunk));
            res.on("end", () => {
              clearTimeout(deadline);
              resolve({
                status: res.statusCode!,
                body: Buffer.concat(chunks).toString(),
                headers: res.headers,
              });
              req.destroy();
            });
            res.on("error", (error) => {
              clearTimeout(deadline);
              reject(error);
            });
          }
        );
        req.on("error", () => {
          clearTimeout(deadline);
          reject(new Error(`Fixture request ${number} failed`));
        });
        req.setTimeout(2_000, () => req.destroy(new Error("Fixture request timed out")));
        req.end(
          options.body ?? (options.method && options.method !== "POST" ? undefined : '{"ok":true}')
        );
      }
    );
  }
  try {
    assert.equal((await send()).body, '{"ok":true}');
    for (const changes of [
      { Origin: undefined },
      { Origin: "null" },
      { Origin: "https://untrusted.invalid" },
      { Host: "untrusted.invalid" },
      { Host: "127.0.0.1:1" },
      { "x-mythx-native-capability": undefined },
      { "x-mythx-native-capability": createNativeCapability() },
      { "Sec-Fetch-Site": "cross-site" },
      { Cookie: `mythx-session=${capability}`, "x-mythx-native-capability": undefined },
      { Host: "evil.invalid", "X-Forwarded-Host": headers.Host, "X-Forwarded-For": "127.0.0.1" },
    ]) {
      const response = await send({ headers: changes });
      assert.equal(response.status, 403);
      assert.equal(response.headers["cache-control"], "no-store");
      assert.equal(response.headers["access-control-allow-origin"], undefined);
      assert(!response.body.includes(capability));
    }
    for (const name of ["Origin", "x-mythx-native-capability", "Content-Type"]) {
      // Bun may coalesce duplicate wire headers; both raw duplicates and joined
      // values must reject, without depending on the HTTP parser's status code.
      assert(
        [400, 403, 415].includes(
          (await send({ headers: { [name]: [String(headers[name]), String(headers[name])] } }))
            .status
        )
      );
    }
    assert.equal((await send({ method: "OPTIONS" })).status, 405);
    assert.equal((await send({ method: "GET" })).status, 405);
    assert.equal((await send({ headers: { "Content-Type": "text/plain" } })).status, 415);
    assert.equal((await send({ headers: { "Content-Encoding": "gzip" } })).status, 415);
    assert.equal((await send({ body: "x".repeat(65) })).status, 413);
    assert.equal(await sendPartial(65), 413);
    assert.equal(await sendPartial(), 408);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Disconnect fixture deadline")), 2_000);
      onDisconnectFailure = (req, error) => {
        clearTimeout(timer);
        try {
          assert(error instanceof NativeRequestError);
          assert.equal(error.code, "native_bad_request");
          assert.equal(req.listenerCount("data"), 0);
          assert.equal(req.listenerCount("end"), 0);
          assert.equal(req.listenerCount("aborted"), 0);
          resolve();
        } catch (failure) {
          reject(failure);
        }
      };
      disconnectClient = connect(port, "127.0.0.1", () => {
        disconnectClient!.write(
          `POST /api/native/disconnect HTTP/1.1\r\nHost: ${headers.Host}\r\nOrigin: ${binding.nativeOrigin}\r\nContent-Type: application/json\r\nx-mythx-native-capability: ${capability}\r\nTransfer-Encoding: chunked\r\n\r\n1\r\n{\r\n`
        );
      });
      disconnectClient.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    assert.equal((await send()).status, 200);
    assert.equal((await send({ body: "not json" })).status, 400);
    assert.equal((await send({ body: Buffer.from([0xff]) })).status, 400);
    assert.equal((await send({ path: "/api/%6eative/status" })).status, 400);
    assert.equal((await send({ path: "/api/native/../chat" })).status, 400);
    assert.equal((await send({ path: "/api/native//status" })).status, 400);
    assert.equal(
      await sendRaw(
        `GET /api/native/status HTTP/1.1\r\nHost: ${headers.Host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`
      ),
      0
    );
    guard.revoke();
    assert.equal((await send()).status, 503);
    guard = createNativeRequestGuard(binding);
    assert.equal((await send()).status, 503);
    guard = createNativeRequestGuard(resolveServerBinding({ HOSTNAME: "0.0.0.0" }), capability);
    assert.equal((await send()).status, 503);
  } finally {
    for (const socket of sockets) socket.destroy();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
