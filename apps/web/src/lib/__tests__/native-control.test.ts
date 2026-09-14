import { describe, expect, it, vi } from "vitest";
import { createNativeControlClient } from "../native-control";

const bootstrap = { launchId: "synthetic-launch", capability: "c".repeat(43) };
const status = { launchId: bootstrap.launchId, nativeExecution: "disabled", runtimes: [] };
const json = (value: unknown) => new Response(JSON.stringify(value));

describe("memory-only native control client", () => {
  it("gets desktop authority only through narrow IPC and never returns it", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(status));
    const invoke = vi.fn().mockResolvedValue(bootstrap);
    const client = createNativeControlClient(fetcher);
    expect(await client.desktop(invoke)).toEqual(status);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("native_control_bootstrap");
    expect(fetcher).toHaveBeenCalledWith(
      "/api/native/status",
      expect.objectContaining({
        cache: "no-store",
        redirect: "error",
        credentials: "omit",
        headers: {
          "Content-Type": "application/json",
          "x-mythx-native-capability": bootstrap.capability,
        },
        body: "{}",
      })
    );
    client.clear();
    await expect(client.status()).rejects.toThrow("unavailable");
  });

  it("exchanges a manually entered code once without URL/cookie/storage delivery", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(bootstrap))
      .mockResolvedValueOnce(json(status));
    expect(await createNativeControlClient(fetcher).pair("p".repeat(43))).toEqual(status);
    expect(fetcher.mock.calls[0]).toEqual([
      "/api/native/pair",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: "p".repeat(43) }),
      }),
    ]);
  });

  it("rejects invalid input before network access", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(createNativeControlClient(fetcher).pair("short")).rejects.toThrow("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    { ...status, launchId: "old-launch" },
    { ...status, nativeExecution: "enabled" },
    { ...status, capability: bootstrap.capability },
  ])("rejects stale or unsafe status and clears authority", async (response) => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(response));
    const client = createNativeControlClient(fetcher);
    await expect(client.desktop(async () => bootstrap)).rejects.toThrow("unavailable");
    await expect(client.status()).rejects.toThrow("unavailable");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("cannot restore authority after navigation clears an in-flight IPC result", async () => {
    let resolve!: (value: unknown) => void;
    const fetcher = vi.fn<typeof fetch>();
    const client = createNativeControlClient(fetcher);
    const pending = client.desktop(
      () =>
        new Promise((done) => {
          resolve = done;
        })
    );
    await Promise.resolve();
    client.clear();
    resolve(bootstrap);
    await expect(pending).rejects.toThrow("unavailable");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sanitizes transport errors", async () => {
    const client = createNativeControlClient(vi.fn<typeof fetch>());
    await expect(
      client.desktop(async () => {
        throw new Error("private raw credential");
      })
    ).rejects.toThrow(/^Native control unavailable; pair again\.$/);
  });

  it("bounds a hung fetch even when the injected fetch ignores abort", async () => {
    const client = createNativeControlClient(() => new Promise(() => {}), 10);
    await expect(client.pair("p".repeat(43))).rejects.toThrow("unavailable");
  });

  it("bounds hung IPC and locally cancels pending IPC on clear", async () => {
    const client = createNativeControlClient(vi.fn<typeof fetch>(), 10);
    await expect(client.desktop(() => new Promise(() => {}))).rejects.toThrow("unavailable");
    const pending = client.desktop(() => new Promise(() => {}));
    client.clear();
    await expect(pending).rejects.toThrow("unavailable");
  });

  it.each(["pair", "status"] as const)(
    "clear aborts pending %s and forbids late adoption",
    async (operation) => {
      let signal: AbortSignal | undefined;
      const fetcher: typeof fetch = (_url, init) => {
        signal = init?.signal ?? undefined;
        return new Promise(() => {});
      };
      const client = createNativeControlClient(fetcher);
      const request =
        operation === "pair" ? client.pair("p".repeat(43)) : client.desktop(async () => bootstrap);
      for (let n = 0; n < 10; n++) await Promise.resolve();
      client.clear();
      await expect(request).rejects.toThrow("unavailable");
      expect(signal?.aborted).toBe(true);
    }
  );

  it("bounds response body size and streaming wait", async () => {
    const tooLarge = createNativeControlClient(async () => json("x".repeat(17_000)));
    await expect(tooLarge.pair("p".repeat(43))).rejects.toThrow("unavailable");
    const stalled = createNativeControlClient(async () => new Response(new ReadableStream()), 10);
    await expect(stalled.pair("p".repeat(43))).rejects.toThrow("unavailable");
  });
});
