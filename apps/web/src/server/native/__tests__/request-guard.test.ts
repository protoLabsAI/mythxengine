import { readFileSync } from "node:fs";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { describe, expect, it } from "vitest";
import { isNativePath } from "../../../lib/native-path";
import {
  createNativeCapability,
  createNativeRequestGuard,
  resolveServerBinding,
} from "../request-guard";
import { runGuardFixture } from "./guard-fixture";
import * as fallback from "../../../app/api/native/[[...path]]/route";

describe("local native boundary", () => {
  it("binds default localhost to actual loopback, with exact origin and strict port", () => {
    expect(resolveServerBinding({})).toEqual({
      hostname: "localhost",
      listenHost: "127.0.0.1",
      port: 3000,
      nativeOrigin: "http://localhost:3000",
    });
    expect(resolveServerBinding({ HOSTNAME: "::1", PORT: "3571" }).nativeOrigin).toBe(
      "http://[::1]:3571"
    );
    expect(resolveServerBinding({ HOSTNAME: "0.0.0.0" }).nativeOrigin).toBeNull();
    for (const HOSTNAME of ["localhost", "127.0.0.1", "::1"]) {
      const binding = resolveServerBinding({ HOSTNAME, PORT: "80" });
      expect(binding.nativeOrigin).toBe(`http://${HOSTNAME === "::1" ? "[::1]" : HOSTNAME}`);
    }
    expect(resolveServerBinding({ HOSTNAME: "local.alias" }).nativeOrigin).toBeNull();
    for (const PORT of ["0", "-1", "65536", "3junk", " 3000", "03", "1.5"]) {
      expect(() => resolveServerBinding({ PORT })).toThrow("Invalid server port");
    }
  });
  it.each([
    "/api/native",
    "/api/native/status.js",
    "/api/native/status?x=1",
    "/API/NATIVE/x",
    "/api/%6eative/x",
    "/api/%6eative/%ff.js",
    "/api/%256eative/%zz.html",
    "/api%2fnative/x",
    "/api/%256eative/x",
    "//api//native/x",
    "/else/../api/native/x",
    "/api/native/../chat",
    "/api\\native/x",
    "http://evil.invalid/api/native/x",
  ])("reserves normalized native alias %s before downstream routing/caches", (path) => {
    expect(isNativePath(path)).toBe(true);
  });
  it.each([
    "/api/chat",
    "/api/native-tools",
    "/native",
    "/ws/game/example",
    "/api/chat?next=/api/native",
  ])("preserves unrelated %s", (path) => {
    expect(isNativePath(path)).toBe(false);
  });
  it("rejects malformed host capabilities and issues independent launch secrets", () => {
    const capability = createNativeCapability();
    expect(capability).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createNativeCapability()).not.toBe(capability);
    expect(() => createNativeRequestGuard(resolveServerBinding({}), "short")).toThrow();
  });
  it("exercises authorization, body bounds and revocation over real HTTP", runGuardFixture);
  it.each(["localhost", "127.0.0.1", "::1"])(
    "accepts browser-canonical default-port authority for %s",
    (HOSTNAME) => {
      const binding = resolveServerBinding({ HOSTNAME, PORT: "80" });
      const capability = createNativeCapability();
      const guard = createNativeRequestGuard(binding, capability);
      const socket = new Socket();
      Object.defineProperties(socket, {
        localAddress: { value: HOSTNAME === "::1" ? "::1" : "127.0.0.1" },
        remoteAddress: { value: HOSTNAME === "::1" ? "::1" : "127.0.0.1" },
      });
      const req = new IncomingMessage(socket);
      req.method = "POST";
      req.url = "/api/native/status";
      const browserUrl = new URL(`http://${HOSTNAME === "::1" ? "[::1]" : HOSTNAME}:80`);
      req.rawHeaders = [
        "Host",
        browserUrl.host,
        "Origin",
        browserUrl.origin,
        "Content-Type",
        "application/json",
        "x-mythx-native-capability",
        capability,
      ];
      expect(() => guard.authorize(req)).not.toThrow();
      socket.destroy();
    }
  );
  it("requires loopback socket identity and unique Host, and rechecks revocation after body arrival", async () => {
    const binding = resolveServerBinding({});
    const capability = createNativeCapability();
    const guard = createNativeRequestGuard(binding, capability);
    const socket = new Socket();
    let remote = "192.0.2.1";
    Object.defineProperties(socket, {
      localAddress: { value: "127.0.0.1" },
      remoteAddress: { get: () => remote },
    });
    const req = new IncomingMessage(socket);
    req.method = "POST";
    req.url = "/api/native/status";
    req.rawHeaders = [
      "Host",
      "localhost:3000",
      "Origin",
      "http://localhost:3000",
      "Content-Type",
      "application/json",
      "x-mythx-native-capability",
      capability,
    ];
    expect(() => guard.authorize(req)).toThrow("native_unauthorized");
    remote = "127.0.0.1";
    req.rawHeaders.push("hOsT", "localhost:3000");
    expect(() => guard.authorize(req)).toThrow("native_bad_request");
    req.rawHeaders.splice(-2);
    const body = guard.readJson(req);
    const rejected = expect(body).rejects.toThrow("native_unavailable");
    guard.revoke();
    req.push(Buffer.from("{}"));
    req.push(null);
    await rejected;
    socket.destroy();
  });
  it("fails closed for every direct-Next method without CORS", async () => {
    for (const method of [
      fallback.GET,
      fallback.HEAD,
      fallback.POST,
      fallback.PUT,
      fallback.PATCH,
      fallback.DELETE,
      fallback.OPTIONS,
    ]) {
      const response = method();
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.has("access-control-allow-origin")).toBe(false);
      expect(await response.json()).toEqual({ error: "native_unavailable" });
    }
  });
  it("installs guards before both wrappers' Next/WS routing and binds the socket", () => {
    for (const file of ["server.ts", "server-prod.ts"]) {
      const source = readFileSync(file, "utf8");
      expect(source).toContain('from "./src/server/native/request-guard"');
      expect(source).toMatch(
        /createServer\(async \(req, res\) => \{\s*if \(rejectUnavailableNativeRequest\(req, res\)\) return;/
      );
      expect(source).toMatch(
        /server.on\("upgrade", \(req, socket, head\) => \{\s*if \(rejectNativeUpgrade\(req, socket\)\) return;/
      );
      expect(source).toContain("server.listen(port, listenHost,");
    }
  });
});
