// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { PassThrough } from "node:stream";
import { readFileSync } from "node:fs";
import { createNativeLifetimeShutdown, createNativeShutdownDeadline } from "../shutdown";
import { readNativeBootstrap, NATIVE_START_PREFIX } from "../bootstrap";
afterEach(() => vi.useRealTimers());
describe("native shutdown deadline", () => {
  it("is idempotent and forces a stuck cleanup once", () => {
    vi.useFakeTimers();
    const force = vi.fn();
    const deadline = createNativeShutdownDeadline(force);
    expect(deadline.begin()).toBe(true);
    expect(deadline.begin()).toBe(false);
    vi.advanceTimersByTime(4_999);
    expect(force).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(force).toHaveBeenCalledTimes(1);
  });
  it("cancels the deadline only on actual completion", () => {
    vi.useFakeTimers();
    const force = vi.fn();
    const deadline = createNativeShutdownDeadline(force);
    deadline.begin();
    deadline.complete();
    vi.advanceTimersByTime(5_000);
    expect(force).not.toHaveBeenCalled();
    expect(deadline.begin()).toBe(false);
  });

  it("starts the deadline during never-settling preparation before cleanup attaches", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const force = vi.fn();
    const owner = createNativeLifetimeShutdown(controller.signal, force);
    const preparing = new Promise<void>(() => {});
    void preparing;
    controller.abort();
    expect(owner.stopped).toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(force).toHaveBeenCalledTimes(1);
    const cleanup = vi.fn().mockResolvedValue(undefined);
    owner.attach(cleanup);
    owner.stop();
    await Promise.resolve();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("handles valid frame then EOF before the bootstrap await continuation", async () => {
    vi.useFakeTimers();
    const input = new PassThrough();
    const pending = readNativeBootstrap("desktop", input);
    input.write(
      NATIVE_START_PREFIX +
        JSON.stringify({
          mode: "desktop",
          nonce: "a".repeat(64),
          capability: "c".repeat(43),
          launchId: "l".repeat(32),
        }) +
        "\n"
    );
    input.emit("end");
    const bootstrap = await pending;
    const force = vi.fn();
    const owner = createNativeLifetimeShutdown(bootstrap!.signal, force);
    expect(owner.stopped).toBe(true);
    vi.advanceTimersByTime(5_000);
    expect(force).toHaveBeenCalledTimes(1);
    input.destroy();
  });

  it("keeps the deadline when attached cleanup rejects or hangs", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const force = vi.fn();
    const owner = createNativeLifetimeShutdown(controller.signal, force);
    owner.attach(async () => {
      throw new Error("synthetic cleanup failure");
    });
    controller.abort();
    await Promise.resolve();
    vi.advanceTimersByTime(5_000);
    expect(force).toHaveBeenCalledTimes(1);
  });

  it("installs lifetime ownership before either wrapper awaits preparation", () => {
    for (const [file, prepare] of [
      ["server.ts", "await app.prepare()"],
      ["server-prod.ts", "await loadStandaloneConfig()"],
    ]) {
      const source = readFileSync(file, "utf8");
      const bootstrap = source.indexOf("const bootstrap = await readNativeBootstrap");
      const lifetime = source.indexOf("createNativeLifetimeShutdown(bootstrap.signal", bootstrap);
      const preparation = source.indexOf(prepare, bootstrap);
      expect(bootstrap).toBeGreaterThan(-1);
      expect(lifetime).toBeGreaterThan(bootstrap);
      expect(lifetime).toBeLessThan(preparation);
      expect(source.indexOf("if (nativeLifetime?.stopped) return;", lifetime)).toBeLessThan(
        preparation
      );
      const attach = source.indexOf("nativeLifetime?.attach(shutdownServer)");
      expect(attach).toBeGreaterThan(preparation);
      expect(source.indexOf("if (nativeLifetime?.stopped) return;", attach)).toBeLessThan(
        source.indexOf("server.listen(port, listenHost,")
      );
    }
  });
});
