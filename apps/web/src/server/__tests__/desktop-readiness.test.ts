import { afterEach, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { PassThrough } from "node:stream";
import { readDesktopBootstrap, publishDesktopReadiness } from "../desktop-readiness";

const nonce = "a".repeat(64);
const record = `MYTHX_DESKTOP_START_V1 ${nonce}\n`;
const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve())))
  );
});

describe("private desktop bootstrap", () => {
  it("leaves generic server stdin untouched", async () => {
    const input = new PassThrough();
    expect(await readDesktopBootstrap(undefined, input)).toBeUndefined();
    expect(input.listenerCount("data")).toBe(0);
  });
  it("accepts one fragmented launch nonce and removes listeners", async () => {
    const input = new PassThrough();
    const result = readDesktopBootstrap("1", input);
    input.write(record.slice(0, 15));
    input.write(record.slice(15));
    expect(await result).toBe(nonce);
    for (const name of ["data", "end", "error"]) expect(input.listenerCount(name)).toBe(0);
  });
  it.each(["", "true", "0"])("rejects invalid desktop mode %s", async (mode) => {
    await expect(readDesktopBootstrap(mode, new PassThrough())).rejects.toThrow(
      "Invalid desktop startup mode"
    );
  });
  it.each([
    `MYTHX_DESKTOP_START_V2 ${nonce}\n`,
    `MYTHX_DESKTOP_START_V1 ${"A".repeat(64)}\n`,
    `MYTHX_DESKTOP_START_V1 short\n`,
    `${record}${record}`,
    "x".repeat(129),
    Buffer.from(record).map((byte) => byte | 128),
  ])("rejects malformed/oversized input (case %#) without echoing it", async (value) => {
    const input = new PassThrough();
    const result = readDesktopBootstrap("1", input);
    input.write(value);
    await expect(result).rejects.toThrow("Desktop startup proof unavailable");
  });
  it("bounds startup waiting", async () => {
    await expect(readDesktopBootstrap("1", new PassThrough(), 5)).rejects.toThrow(
      "Desktop startup proof unavailable"
    );
  });
  it.each(["end", "error"])("fails on premature %s", async (event) => {
    const input = new PassThrough();
    const result = readDesktopBootstrap("1", input);
    if (event === "end") input.end("partial");
    else input.emit("error", new Error("secret child content"));
    await expect(result).rejects.toThrow("Desktop startup proof unavailable");
  });
  it("emits identity only for an owned successful loopback listen", async () => {
    const server = createServer();
    servers.push(server);
    const output = new PassThrough();
    expect(() => publishDesktopReadiness(nonce, server, output, process.pid)).toThrow(
      "Desktop server identity unavailable"
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    publishDesktopReadiness(nonce, server, output, process.pid);
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Fixture did not bind");
    expect(output.read().toString()).toBe(
      `MYTHX_DESKTOP_READY_V1 ${nonce} ${process.pid} ${address.port}\n`
    );
  });
  it("rejects a nonloopback listener", async () => {
    const server = createServer();
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    expect(() => publishDesktopReadiness(nonce, server, new PassThrough(), process.pid)).toThrow(
      "Desktop server identity unavailable"
    );
  });
  it("does not emit readiness for generic server startup", () => {
    const output = new PassThrough();
    publishDesktopReadiness(undefined, createServer(), output, process.pid);
    expect(output.read()).toBeNull();
  });
});
