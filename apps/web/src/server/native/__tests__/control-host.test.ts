// @vitest-environment node
import { createServer, request, type Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createNativeControlHost } from "../control-host";
import {
  createNativePairingGuard,
  NativeRequestError,
  resolveServerBinding,
  sendNativeFailure,
} from "../request-guard";
import type { NativeBootstrap } from "../bootstrap";

const code = "p".repeat(43);
const capability = "c".repeat(43);
const launchId = "l".repeat(32);
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    })
  );
});

async function fixture(mode?: "dev" | "desktop", activate = true) {
  const controller = new AbortController();
  const server = createServer(async (req, res) => {
    if (!(await host.handle(req, res))) {
      res.writeHead(404);
      res.end();
    }
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Synthetic bind failed");
  const binding = resolveServerBinding({ HOSTNAME: "127.0.0.1", PORT: String(address.port) });
  const common = { nonce: "a".repeat(64), capability, launchId, signal: controller.signal };
  const bootstrap: NativeBootstrap | undefined =
    mode === "dev"
      ? { ...common, mode, pairingCode: code }
      : mode === "desktop"
        ? { ...common, mode }
        : undefined;
  const host = createNativeControlHost(binding, bootstrap);
  if (activate) host.activate();
  const origin = binding.nativeOrigin!;
  const post = (path: string, body: unknown, extra: Record<string, string> = {}) =>
    fetch(origin + path, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json", ...extra },
      body: JSON.stringify(body),
    });
  return { host, controller, origin, post };
}

describe("integrated native control authority", () => {
  it("ordinary dev stays unavailable, including pairing with a guessed code", async () => {
    const { post } = await fixture();
    for (const path of ["/api/native/status", "/api/native/pair", "/api/native/execute"]) {
      const response = await post(path, { code }, { "x-mythx-native-capability": capability });
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.has("access-control-allow-origin")).toBe(false);
    }
  });
  it("requires actual activation after bind and authenticates status", async () => {
    const { host, post } = await fixture("desktop", false);
    expect((await post("/api/native/status", {})).status).toBe(503);
    host.activate();
    expect((await post("/api/native/status", {})).status).toBe(403);
    const response = await post(
      "/api/native/status",
      {},
      { "x-mythx-native-capability": capability }
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ launchId, nativeExecution: "disabled", runtimes: [] });
    expect((await post("/api/native/pair", { code })).status).toBe(403);
  });
  it("exchanges one operator code once, then requires the separate capability", async () => {
    const { post } = await fixture("dev");
    const response = await post("/api/native/pair", { code });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ launchId, capability });
    expect((await post("/api/native/pair", { code })).status).toBe(503);
    expect(
      (await post("/api/native/status", {}, { "x-mythx-native-capability": code })).status
    ).toBe(403);
    expect(
      (await post("/api/native/status", {}, { "x-mythx-native-capability": capability })).status
    ).toBe(200);
  });
  it("checks forged Origin/media/body bounds before consuming code attempts", async () => {
    const { post } = await fixture("dev");
    for (let n = 0; n < 6; n++) {
      expect(
        (await post("/api/native/pair", { code: "wrong" }, { Origin: "https://foreign.example" }))
          .status
      ).toBe(403);
    }
    expect(
      (await post("/api/native/pair", { code }, { "Content-Type": "text/plain" })).status
    ).toBe(415);
    expect((await post("/api/native/pair", { code: "x".repeat(300) })).status).toBe(413);
    expect((await post("/api/native/pair", { code })).status).toBe(200);
  });
  it("fails closed after five bad codes and never reflects secret/raw input", async () => {
    const { post } = await fixture("dev");
    for (let n = 0; n < 5; n++) {
      const response = await post("/api/native/pair", { code: "private wrong value" });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "native_unauthorized" });
    }
    expect((await post("/api/native/pair", { code })).status).toBe(503);
  });
  it("does not accept browser runtime/path/env inputs or model routes", async () => {
    const { post } = await fixture("desktop");
    const headers = { "x-mythx-native-capability": capability };
    expect(
      (await post("/api/native/status", { executable: "/evil", cwd: "/", env: {} }, headers)).status
    ).toBe(400);
    for (const path of [
      "/api/native/execute",
      "/api/native/status?code=ignored",
      "/api/native/status.js",
    ]) {
      expect((await post(path, {}, headers)).status).toBe(503);
    }
  });
  it("lifetime abort revokes pairing and capability, including in-flight bodies", async () => {
    const { controller, origin, post } = await fixture("dev");
    const result = new Promise<number>((resolve, reject) => {
      const req = request(
        origin + "/api/native/pair",
        { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" } },
        (res) => {
          res.resume();
          resolve(res.statusCode!);
        }
      );
      req.on("error", reject);
      req.write('{"code":');
      setTimeout(() => {
        controller.abort();
        req.end(JSON.stringify(code) + "}");
      }, 10);
    });
    expect(await result).toBe(503);
    expect(
      (await post("/api/native/status", {}, { "x-mythx-native-capability": capability })).status
    ).toBe(503);
    expect((await post("/api/native/pair", { code })).status).toBe(503);
  });
  it("never activates an already-dead launch", async () => {
    const { controller, host } = await fixture("dev", false);
    controller.abort();
    expect(() => host.activate()).toThrow("native_unavailable");
  });
  it("bounds pairing lifetime and strictly validates wire shape", async () => {
    let now = 0;
    const server = createServer(async (req, res) => {
      try {
        await pairing.exchange(req);
        res.end("ok");
      } catch (error) {
        sendNativeFailure(res, error as NativeRequestError);
      }
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Synthetic bind failed");
    const binding = resolveServerBinding({ HOSTNAME: "127.0.0.1", PORT: String(address.port) });
    const pairing = createNativePairingGuard(binding, code, () => now);
    pairing.activate();
    const post = (body: unknown) =>
      fetch(binding.nativeOrigin + "/api/native/pair", {
        method: "POST",
        headers: { Origin: binding.nativeOrigin!, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    expect((await post({ code, extra: true })).status).toBe(403);
    now = 300_000;
    expect((await post({ code })).status).toBe(503);
  });
});
