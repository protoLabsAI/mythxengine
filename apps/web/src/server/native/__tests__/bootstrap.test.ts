// @vitest-environment node
import { PassThrough } from "node:stream";
import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { NATIVE_START_PREFIX, publishNativeReadiness, readNativeBootstrap } from "../bootstrap";

const authority = {
  mode: "desktop",
  nonce: "a".repeat(64),
  capability: "c".repeat(43),
  launchId: "l".repeat(32),
};
const frame = (value: unknown) => `${NATIVE_START_PREFIX}${JSON.stringify(value)}\n`;

describe("private native bootstrap lifetime", () => {
  it("leaves ordinary startup unavailable without consuming stdin", async () => {
    const input = new PassThrough();
    expect(await readNativeBootstrap(undefined, input)).toBeUndefined();
    expect(input.listenerCount("data")).toBe(0);
  });
  it("accepts split strict frame and retains revocation on EOF", async () => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    const bytes = frame(authority);
    input.write(bytes.slice(0, 20));
    input.write(bytes.slice(20));
    const result = await pending;
    expect(result).toMatchObject(authority);
    expect(result?.signal.aborted).toBe(false);
    input.end();
    await new Promise<void>((resolve) => input.once("end", resolve));
    expect(result?.signal.aborted).toBe(true);
  });
  it.each(["\n", frame(authority), "unexpected"])(
    "revokes on later control data",
    async (extra) => {
      const input = new PassThrough();
      const pending = readNativeBootstrap("desktop", input);
      input.write(frame(authority));
      const result = await pending;
      input.write(extra);
      expect(result?.signal.aborted).toBe(true);
      input.destroy();
    }
  );
  it.each([
    { ...authority, pairingCode: "p".repeat(43) },
    { ...authority, mode: "dev" },
    { ...authority, capability: "bad" },
    { ...authority, extra: true },
  ])("rejects invalid or mismatched authority", async (value) => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(frame(value));
    await expect(pending).rejects.toThrow(/^Native bootstrap unavailable$/);
    input.destroy();
  });
  it("requires distinct explicit dev mode plus pairing code", async () => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("dev", input);
    input.write(frame({ ...authority, mode: "dev", pairingCode: "p".repeat(43) }));
    expect(await pending).toMatchObject({ mode: "dev", pairingCode: "p".repeat(43) });
    input.destroy();
  });
  it.each([
    "x".repeat(513),
    frame(authority) + "extra",
    "MYTHX_DESKTOP_START_V1 " + "a".repeat(64) + "\n",
  ])("bounds and rejects malformed frame without fallback", async (value) => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(value);
    await expect(pending).rejects.toThrow("unavailable");
    input.destroy();
  });
  it("revokes a parsed frame before an await continuation can adopt it", async () => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(frame(authority));
    input.emit("error", new Error("synthetic private error"));
    expect((await pending)?.signal.aborted).toBe(true);
    input.emit("error", new Error("second safe error"));
    input.destroy();
  });
  it("bounds startup time", async () => {
    const input = new PassThrough();
    await expect(readNativeBootstrap("desktop", input, 10)).rejects.toThrow("unavailable");
    input.destroy();
  });

  it("publishes only nonce/PID/port for an actual live loopback listener", async () => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(frame(authority));
    const bootstrap = await pending;
    const output = new PassThrough();
    const server = createServer();
    expect(() => publishNativeReadiness(bootstrap, server, output, process.pid)).toThrow(
      "unavailable"
    );
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      publishNativeReadiness(bootstrap, server, output, process.pid);
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Synthetic bind failed");
      expect(output.read().toString()).toBe(
        `MYTHX_NATIVE_READY_V2 ${authority.nonce} ${process.pid} ${address.port}\n`
      );
      input.emit("error", new Error("private synthetic failure"));
      expect(() => publishNativeReadiness(bootstrap, server, output, process.pid)).toThrow(
        "unavailable"
      );
    } finally {
      input.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("does not publish proof on non-loopback or ordinary startup", async () => {
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(frame(authority));
    const bootstrap = await pending;
    const output = new PassThrough();
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "0.0.0.0", resolve));
    try {
      expect(() => publishNativeReadiness(bootstrap, server, output, process.pid)).toThrow(
        "unavailable"
      );
      publishNativeReadiness(undefined, server, output, process.pid);
      expect(output.read()).toBeNull();
    } finally {
      input.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
