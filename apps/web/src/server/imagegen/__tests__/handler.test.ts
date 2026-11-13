import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryEventBusProvider } from "../../eventBus/providers/memory";
import type { BusEvent } from "../../eventBus";
import { startImageGenHandler } from "../handler";
import { ImageGenJobStore } from "../job-store";
import type { MediaEntry } from "@mythxengine/storage";
import { DEFAULT_IMAGE_GEN_SETTINGS, ImageGenSettingsSchema } from "@mythxengine/tools";
import type { ImageGenConfig } from "@mythxengine/types";

const SESSION_ID = "image-session";

function requestEvent(
  requestId: string,
  ownerSessionId = SESSION_ID,
  payloadSessionId = ownerSessionId
): BusEvent {
  return {
    id: `event-${requestId}`,
    type: "IMAGEGEN_REQUEST",
    channel: "imagegen:requests",
    timestamp: Date.now(),
    source: { type: "client", role: "player" },
    sessionId: ownerSessionId,
    payload: {
      requestId,
      mode: "txt2img",
      prompt: "a lantern in rain",
      width: 64,
      height: 64,
      steps: 4,
      cfgScale: 1.5,
      quality: "lightning",
      sessionId: payloadSessionId,
    },
  };
}

function commandEvent(
  type: "IMAGEGEN_CANCEL" | "IMAGEGEN_STATUS",
  requestId: string,
  sessionId = SESSION_ID
): BusEvent {
  return {
    id: `${type}-${requestId}`,
    type,
    channel: "imagegen:requests",
    timestamp: Date.now(),
    source: { type: "client", role: "player" },
    sessionId,
    payload: { requestId },
  };
}

function pngResponse(): Response {
  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
  png.write("IHDR", 12, "ascii");
  png.writeUInt32BE(96, 16);
  png.writeUInt32BE(48, 20);
  return new Response(png, {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "X-Seed": "42",
      // Deliberately stale: decoded bytes are authoritative after cleanup.
      "X-Width": "64",
      "X-Height": "64",
      "X-Generation-Time-Ms": "12",
      "X-Model": "stabilityai/sdxl",
      "X-Native-Size": "24x12",
      "X-Palette-Colors": "16",
    },
  });
}

function waitForTerminal(
  bus: MemoryEventBusProvider,
  requestId: string,
  sessionId = SESSION_ID
): Promise<BusEvent> {
  return new Promise((resolve) => {
    const unsubscribe = bus.subscribe(`imagegen:${requestId}:progress`, (event) => {
      if (event.sessionId !== sessionId) return;
      if (event.type !== "IMAGEGEN_COMPLETE" && event.type !== "IMAGEGEN_ERROR") return;
      unsubscribe();
      resolve(event);
    });
  });
}

const cleanups: Array<() => void> = [];

afterEach(async () => {
  while (cleanups.length) cleanups.pop()?.();
});

const CONFIGURED_PIXELGEN: ImageGenConfig = {
  imagesApi: null,
  pixelgenUrl: "http://pixelgen.test",
  steps: 4,
  cfgScale: 1.5,
  pixelCleanup: true,
  upscaleFactor: 4,
};

function harness(
  fetchImpl: typeof fetch,
  deadlineMs = 1_000,
  resolveWorldPackId: (sessionId: string) => Promise<string | null | undefined> = async () =>
    undefined,
  getConfig: () => ImageGenConfig = () => CONFIGURED_PIXELGEN
) {
  const directory = mkdtempSync(join(tmpdir(), "mythx-image-jobs-"));
  const store = new ImageGenJobStore(join(directory, "jobs.sqlite"));
  const bus = new MemoryEventBusProvider();
  const mediaManager = {
    save: vi.fn(async (_ownerId: string, _entry: MediaEntry, _data: Buffer) => {}),
  };
  const worldMediaManager = {
    save: vi.fn(async (_ownerId: string, _entry: MediaEntry, _data: Buffer) => {}),
  };
  const readFile = vi.fn(async (_path: string) => Buffer.from("reference-image"));
  const stop = startImageGenHandler(bus, {
    jobStore: store,
    fetch: fetchImpl,
    mediaManager,
    worldMediaManager,
    readFile,
    deadlineMs,
    randomUUID: () => "00000000-0000-4000-8000-000000000042",
    resolveWorldPackId,
    getConfig,
  });
  cleanups.push(() => {
    stop();
    store.close();
    void bus.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return { bus, store, mediaManager, worldMediaManager, readFile, stop, directory };
}

describe("standalone image job lifecycle", () => {
  it("rejects out-of-range generation controls before provider work starts", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "oversized-request");
    const request = requestEvent("oversized-request");
    request.payload = { ...(request.payload as object), width: 100_000, steps: 10_000 };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "oversized-request",
      error: "Invalid image generation request",
      code: "INVALID_PARAMS",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(store.get("oversized-request", SESSION_ID)).toBeNull();
  });

  it("rejects remote img2img references without making a network request", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, readFile } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "remote-reference");
    const request = requestEvent("remote-reference");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: "http://169.254.169.254/latest/meta-data/",
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "remote-reference",
      error: "Invalid image generation request",
      code: "INVALID_PARAMS",
    });
    expect(readFile).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a missing provider configuration honestly, not as a GPU failure", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store } = harness(fetchImpl, 1_000, async () => undefined, () => ({
      ...CONFIGURED_PIXELGEN,
      pixelgenUrl: null,
    }));
    const terminal = waitForTerminal(bus, "unconfigured");

    bus.publish("imagegen:requests", requestEvent("unconfigured"));

    expect((await terminal).payload).toMatchObject({
      requestId: "unconfigured",
      error: "No pixelgen server is configured (Settings → Image Gen, or PIXELGEN_URL)",
      code: "INVALID_PARAMS",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(store.get("unconfigured", SESSION_ID)?.error?.code).toBe("INVALID_PARAMS");
  });

  it("keeps GPU_ERROR for a provider that answers non-OK", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("model not loaded", { status: 500 })
    ) as typeof fetch;
    const { bus, store } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "provider-down");

    bus.publish("imagegen:requests", requestEvent("provider-down"));

    expect((await terminal).payload).toMatchObject({
      requestId: "provider-down",
      code: "GPU_ERROR",
    });
    expect(store.get("provider-down", SESSION_ID)?.error?.code).toBe("GPU_ERROR");
  });

  it("reports an unauthorized img2img reference as INVALID_PARAMS without provider work", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "foreign-pack");
    const request = requestEvent("foreign-pack");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: "/api/media/world/foreign-pack/reference.png",
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "foreign-pack",
      error: "Reference image must belong to the active session's world pack",
      code: "INVALID_PARAMS",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("loads an owned img2img reference from local media storage", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, readFile } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "owned-reference");
    const request = requestEvent("owned-reference");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: `/api/media/${SESSION_ID}/reference.png`,
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).type).toBe("IMAGEGEN_COMPLETE");
    expect(readFile).toHaveBeenCalledWith(
      expect.stringMatching(/sessions[/\\]image-session[/\\]media[/\\]reference\.png$/)
    );
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(vi.mocked(fetchImpl).mock.calls[0]?.[0]).toBe("http://pixelgen.test/generate/img2img");
  });

  it("reports a missing img2img reference file as INVALID_PARAMS", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, readFile } = harness(fetchImpl);
    readFile.mockRejectedValue(
      Object.assign(new Error("ENOENT: no such file or directory"), { code: "ENOENT" })
    );
    const terminal = waitForTerminal(bus, "missing-reference");
    const request = requestEvent("missing-reference");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: `/api/media/${SESSION_ID}/reference.png`,
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "missing-reference",
      error: "Reference image was not found in the session's media",
      code: "INVALID_PARAMS",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("reports a non-ENOENT reference read failure as STORAGE_ERROR and logs the cause", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store, readFile } = harness(fetchImpl);
    const readError = Object.assign(new Error("EACCES: permission denied"), { code: "EACCES" });
    readFile.mockRejectedValue(readError);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const terminal = waitForTerminal(bus, "unreadable-reference");
    const request = requestEvent("unreadable-reference");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: `/api/media/${SESSION_ID}/reference.png`,
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "unreadable-reference",
      error: "Reference image could not be read from media storage",
      code: "STORAGE_ERROR",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(store.get("unreadable-reference", SESSION_ID)?.error?.code).toBe("STORAGE_ERROR");
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("Failed to read reference image"),
      readError
    );
  });

  it("reports a session media save failure after a successful generation as STORAGE_ERROR", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store, mediaManager } = harness(fetchImpl);
    const saveError = Object.assign(new Error("ENOSPC: no space left on device"), {
      code: "ENOSPC",
    });
    mediaManager.save.mockRejectedValue(saveError);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const terminal = waitForTerminal(bus, "save-fails");

    bus.publish("imagegen:requests", requestEvent("save-fails"));

    expect((await terminal).payload).toMatchObject({
      requestId: "save-fails",
      error: "Generated image could not be saved to session media storage",
      code: "STORAGE_ERROR",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(store.get("save-fails", SESSION_ID)?.error?.code).toBe("STORAGE_ERROR");
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("could not be saved to session media storage"),
      saveError
    );
  });

  it("reports a world media save failure after a successful generation as STORAGE_ERROR", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store, worldMediaManager } = harness(fetchImpl, 1_000, async () => "world-b");
    worldMediaManager.save.mockRejectedValue(
      Object.assign(new Error("EIO: i/o error"), { code: "EIO" })
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const terminal = waitForTerminal(bus, "world-save-fails", "session-a");
    const request = requestEvent("world-save-fails", "session-a");
    request.payload = {
      ...(request.payload as Record<string, unknown>),
      worldPackId: "world-b",
      entityId: "npc-b",
      entityType: "npc",
      imageRole: "portrait",
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "world-save-fails",
      error: "Generated image could not be saved to world media storage",
      code: "STORAGE_ERROR",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(store.get("world-save-fails", "session-a")?.error?.code).toBe("STORAGE_ERROR");
  });

  it("reports a world-pack ownership lookup failure after generation as STORAGE_ERROR", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const resolveWorldPackId = vi.fn(async (): Promise<string | null | undefined> => {
      throw new Error("database is locked");
    });
    const { bus, store, mediaManager, worldMediaManager } = harness(
      fetchImpl,
      1_000,
      resolveWorldPackId
    );
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const terminal = waitForTerminal(bus, "resolve-fails", "session-a");
    const request = requestEvent("resolve-fails", "session-a");
    request.payload = {
      ...(request.payload as Record<string, unknown>),
      worldPackId: "world-b",
      entityId: "npc-b",
      entityType: "npc",
      imageRole: "portrait",
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "resolve-fails",
      error: "Session's world pack could not be resolved from storage",
      code: "STORAGE_ERROR",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(mediaManager.save).not.toHaveBeenCalled();
    expect(worldMediaManager.save).not.toHaveBeenCalled();
    expect(store.get("resolve-fails", "session-a")?.error?.code).toBe("STORAGE_ERROR");
  });

  it("reports an img2img ownership lookup failure as STORAGE_ERROR without provider work", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const resolveWorldPackId = vi.fn(async (): Promise<string | null | undefined> => {
      throw new Error("database is locked");
    });
    const { bus, store } = harness(fetchImpl, 1_000, resolveWorldPackId);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const terminal = waitForTerminal(bus, "reference-resolve-fails", "session-a");
    const request = requestEvent("reference-resolve-fails", "session-a");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: "/api/media/world/world-b/reference.png",
      strength: 0.5,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      requestId: "reference-resolve-fails",
      error: "Session's world pack could not be resolved from storage",
      code: "STORAGE_ERROR",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(store.get("reference-resolve-fails", "session-a")?.error?.code).toBe("STORAGE_ERROR");
  });

  it("isolates active cancellation when two sessions reuse a request ID", async () => {
    const signals: AbortSignal[] = [];
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal) {
            signals.push(signal);
            signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
          }
        })
    ) as typeof fetch;
    const { bus, store } = harness(fetchImpl);
    const cancelled = waitForTerminal(bus, "shared-request", "session-a");

    bus.publish("imagegen:requests", requestEvent("shared-request", "session-a"));
    bus.publish("imagegen:requests", requestEvent("shared-request", "session-b"));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(2));
    bus.publish(
      "imagegen:requests",
      commandEvent("IMAGEGEN_CANCEL", "shared-request", "session-a")
    );

    expect((await cancelled).payload).toMatchObject({ code: "CANCELLED" });
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);
    expect(store.get("shared-request", "session-a")?.status).toBe("cancelled");
    expect(store.get("shared-request", "session-b")?.status).toBe("running");

    const cancelledB = waitForTerminal(bus, "shared-request", "session-b");
    bus.publish(
      "imagegen:requests",
      commandEvent("IMAGEGEN_CANCEL", "shared-request", "session-b")
    );
    expect((await cancelledB).payload).toMatchObject({ code: "CANCELLED" });
  });

  it("uses the authoritative WebSocket session for session media writes", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, mediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "owned-path", "session-a");

    bus.publish(
      "imagegen:requests",
      requestEvent("owned-path", "session-a", "attacker-controlled-session")
    );

    const result = await terminal;
    expect(result.payload).toMatchObject({
      imageUrl: "/api/media/session-a/gen_00000000-0000-4000-8000-000000000042.png",
      width: 96,
      height: 48,
      seed: 42,
      requestedSeed: null,
      provenance: {
        provider: "pixelgen",
        model: "stabilityai/sdxl",
        requestedDimensions: { width: 64, height: 64 },
        outputDimensions: { width: 96, height: 48 },
      },
    });
    expect(mediaManager.save).toHaveBeenCalledWith(
      "session-a",
      expect.any(Object),
      expect.any(Buffer)
    );
    expect(mediaManager.save.mock.calls[0][1]).toMatchObject({
      width: 96,
      height: 48,
      generation: {
        requestedSeed: null,
        seed: 42,
        controls: {
          steps: 4,
          cfgScale: 1.5,
          pixelCleanup: true,
          reducePalette: true,
          maxColors: 64,
          pixelUpscale: 4,
        },
      },
    });
  });

  it("keeps txt2img pixel cleanup working at upscale 1 with the fixed cell size", async () => {
    // pixel_scale 1 would mean "downscale by 1" — cleanup would do nothing,
    // so the 1× ("none") setting would silently return unclean art.
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, mediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "upscale-one");
    const request = requestEvent("upscale-one");
    request.payload = { ...(request.payload as object), pixelUpscale: 1 };

    bus.publish("imagegen:requests", request);

    expect((await terminal).type).toBe("IMAGEGEN_COMPLETE");
    const body = JSON.parse(String(vi.mocked(fetchImpl).mock.calls[0]?.[1]?.body));
    expect(body).toMatchObject({ upscale_factor: 1, pixel_scale: 4 });
    expect(mediaManager.save.mock.calls[0][1]).toMatchObject({
      generation: { controls: { pixelUpscale: 1, pixelScale: 4 } },
    });
  });

  it("keeps img2img pixel cleanup working at upscale 1 with the fixed cell size", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, mediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "img2img-upscale-one");
    const request = requestEvent("img2img-upscale-one");
    request.payload = {
      ...(request.payload as object),
      mode: "img2img",
      initImageUrl: `/api/media/${SESSION_ID}/reference.png`,
      strength: 0.5,
      pixelUpscale: 1,
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).type).toBe("IMAGEGEN_COMPLETE");
    const form = vi.mocked(fetchImpl).mock.calls[0]?.[1]?.body as FormData;
    expect(form.get("upscale_factor")).toBe("1");
    expect(form.get("pixel_scale")).toBe("4");
    expect(mediaManager.save.mock.calls[0][1]).toMatchObject({
      generation: { controls: { pixelUpscale: 1, pixelScale: 4 } },
    });
  });

  it("keeps an unavailable actual seed explicitly unknown", async () => {
    const response = pngResponse();
    response.headers.delete("X-Seed");
    const fetchImpl = vi.fn(async () => response) as typeof fetch;
    const { bus, store } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "unknown-seed");
    const request = requestEvent("unknown-seed");
    request.payload = { ...(request.payload as object), seed: 77 };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({ seed: null, requestedSeed: 77 });
    expect(store.get("unknown-seed", SESSION_ID)?.result?.provenance).toMatchObject({
      seed: null,
      requestedSeed: 77,
    });
  });

  it("drops negative provider metrics before saving durable provenance", async () => {
    const response = pngResponse();
    response.headers.set("X-Generation-Time-Ms", "-12");
    response.headers.set("X-Cleanup-Time-Ms", "-3.5");
    response.headers.set("X-Palette-Colors", "-16");
    response.headers.delete("X-Native-Size");
    const fetchImpl = vi.fn(async () => response) as typeof fetch;
    const { bus, mediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "invalid-metrics");

    bus.publish("imagegen:requests", requestEvent("invalid-metrics"));

    expect((await terminal).payload).toMatchObject({ generationTimeMs: 0 });
    expect(mediaManager.save.mock.calls[0][1].generation?.providerMetadata).toBeUndefined();
  });

  it("does not let a session job write into a client-selected world pack", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, mediaManager, worldMediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "cross-pack", "session-a");
    const request = requestEvent("cross-pack", "session-a");
    request.payload = {
      ...(request.payload as Record<string, unknown>),
      worldPackId: "world-b",
      entityId: "npc-b",
      entityType: "npc",
      imageRole: "portrait",
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      imageUrl: "/api/media/session-a/gen_00000000-0000-4000-8000-000000000042.png",
    });
    expect(mediaManager.save).toHaveBeenCalledOnce();
    expect(worldMediaManager.save).not.toHaveBeenCalled();
  });

  it("writes an entity into the world pack owned by the gameplay session", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const resolveWorldPackId = vi.fn(async () => "world-b");
    const { bus, mediaManager, worldMediaManager } = harness(fetchImpl, 1_000, resolveWorldPackId);
    const terminal = waitForTerminal(bus, "owned-world", "session-a");
    const request = requestEvent("owned-world", "session-a");
    request.payload = {
      ...(request.payload as Record<string, unknown>),
      worldPackId: "world-b",
      entityId: "npc-b",
      entityType: "npc",
      imageRole: "portrait",
    };

    bus.publish("imagegen:requests", request);

    expect((await terminal).payload).toMatchObject({
      imageUrl: "/api/media/world/world-b/gen_00000000-0000-4000-8000-000000000042.png",
    });
    expect(resolveWorldPackId).toHaveBeenCalledWith("session-a");
    expect(worldMediaManager.save).toHaveBeenCalledWith(
      "world-b",
      expect.any(Object),
      expect.any(Buffer)
    );
    expect(mediaManager.save).not.toHaveBeenCalled();
  });

  it("aborts provider work and never saves after cancellation is accepted", async () => {
    let observedSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          observedSignal = init?.signal ?? undefined;
          observedSignal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        })
    ) as typeof fetch;
    const { bus, store, mediaManager } = harness(fetchImpl);
    const terminal = waitForTerminal(bus, "cancel-me");

    bus.publish("imagegen:requests", requestEvent("cancel-me"));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    bus.publish("imagegen:requests", commandEvent("IMAGEGEN_CANCEL", "cancel-me"));

    const event = await terminal;
    expect(event.type).toBe("IMAGEGEN_ERROR");
    expect(event.payload).toMatchObject({ requestId: "cancel-me", code: "CANCELLED" });
    expect(observedSignal?.aborted).toBe(true);
    expect(mediaManager.save).not.toHaveBeenCalled();
    expect(store.get("cancel-me", SESSION_ID)?.status).toBe("cancelled");
  });

  it("lets completion win once the media commit has started", async () => {
    let releaseSave!: () => void;
    const saveBarrier = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store, mediaManager } = harness(fetchImpl);
    mediaManager.save.mockImplementationOnce(() => saveBarrier);
    const events: BusEvent[] = [];
    bus.subscribe("imagegen:commit-wins:progress", (event) => {
      events.push(event);
    });
    const terminal = waitForTerminal(bus, "commit-wins");

    bus.publish("imagegen:requests", requestEvent("commit-wins"));
    await vi.waitFor(() => expect(mediaManager.save).toHaveBeenCalledOnce());
    expect(store.get("commit-wins", SESSION_ID)?.status).toBe("committing");
    bus.publish("imagegen:requests", commandEvent("IMAGEGEN_CANCEL", "commit-wins"));
    expect(store.get("commit-wins", SESSION_ID)?.status).toBe("committing");
    releaseSave();

    expect((await terminal).type).toBe("IMAGEGEN_COMPLETE");
    expect(store.get("commit-wins", SESSION_ID)?.status).toBe("complete");
    expect(events.some((event) => (event.payload as { code?: string }).code === "CANCELLED")).toBe(
      false
    );
  });

  it("times out a provider that never settles and clears it without saving", async () => {
    const fetchImpl = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        })
    ) as typeof fetch;
    const { bus, store, mediaManager } = harness(fetchImpl, 20);
    const terminal = waitForTerminal(bus, "stuck");

    bus.publish("imagegen:requests", requestEvent("stuck"));

    const event = await terminal;
    expect(event.payload).toMatchObject({ requestId: "stuck", code: "TIMEOUT" });
    expect(store.get("stuck", SESSION_ID)?.status).toBe("error");
    expect(mediaManager.save).not.toHaveBeenCalled();
  });

  it("cannot save or complete after shutdown when a provider ignores abort", async () => {
    let release!: (response: Response) => void;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        })
    ) as typeof fetch;
    const { bus, store, mediaManager, stop } = harness(fetchImpl, 10_000);
    const events: BusEvent[] = [];
    bus.subscribe("imagegen:shutdown-running:progress", (event) => {
      events.push(event);
    });
    const interrupted = waitForTerminal(bus, "shutdown-running");

    bus.publish("imagegen:requests", requestEvent("shutdown-running"));
    await vi.waitFor(() => expect(fetchImpl).toHaveBeenCalledOnce());
    stop();

    expect((await interrupted).payload).toMatchObject({ code: "TIMEOUT" });
    expect(store.get("shutdown-running", SESSION_ID)?.status).toBe("error");
    release(pngResponse());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mediaManager.save).not.toHaveBeenCalled();
    expect(store.get("shutdown-running", SESSION_ID)?.status).toBe("error");
    expect(events.at(-1)?.type).toBe("IMAGEGEN_ERROR");
  });

  it("recovers a missed completion from durable status after handler restart", async () => {
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, stop, directory } = harness(fetchImpl);
    const firstTerminal = waitForTerminal(bus, "recover-me");
    bus.publish("imagegen:requests", requestEvent("recover-me"));
    expect((await firstTerminal).type).toBe("IMAGEGEN_COMPLETE");

    stop();
    const reopened = new ImageGenJobStore(join(directory, "jobs.sqlite"));
    const stopReopened = startImageGenHandler(bus, {
      jobStore: reopened,
      fetch: fetchImpl,
      mediaManager: { save: vi.fn(async () => {}) },
      worldMediaManager: { save: vi.fn(async () => {}) },
      getConfig: () => ({
        imagesApi: null,
        pixelgenUrl: "http://pixelgen.test",
        steps: 4,
        cfgScale: 1.5,
        quality: "lightning",
        pixelCleanup: true,
        upscaleFactor: 4,
      }),
    });
    const recovered = waitForTerminal(bus, "recover-me");
    bus.publish("imagegen:requests", commandEvent("IMAGEGEN_STATUS", "recover-me"));

    expect((await recovered).payload).toMatchObject({
      requestId: "recover-me",
      imageUrl: "/api/media/image-session/gen_00000000-0000-4000-8000-000000000042.png",
    });
    stopReopened();
    reopened.close();
  });

  it("turns work interrupted by a server restart into a retryable timeout", async () => {
    const directory = mkdtempSync(join(tmpdir(), "mythx-image-jobs-restart-"));
    const path = join(directory, "jobs.sqlite");
    const beforeRestart = new ImageGenJobStore(path);
    beforeRestart.start("interrupted", SESSION_ID, 100, 200);
    beforeRestart.close();

    const store = new ImageGenJobStore(path);
    const bus = new MemoryEventBusProvider();
    const stop = startImageGenHandler(bus, {
      jobStore: store,
      fetch: vi.fn() as typeof fetch,
      mediaManager: { save: vi.fn(async () => {}) },
      worldMediaManager: { save: vi.fn(async () => {}) },
      now: () => 300,
      getConfig: () => ({
        imagesApi: null,
        pixelgenUrl: "http://pixelgen.test",
        steps: 4,
        cfgScale: 1.5,
        quality: "lightning",
        pixelCleanup: true,
        upscaleFactor: 4,
      }),
    });
    const recovered = waitForTerminal(bus, "interrupted");
    bus.publish("imagegen:requests", commandEvent("IMAGEGEN_STATUS", "interrupted"));

    expect((await recovered).payload).toMatchObject({
      requestId: "interrupted",
      code: "TIMEOUT",
    });
    stop();
    store.close();
    await bus.close();
    rmSync(directory, { recursive: true, force: true });
  });
});

describe("invalid stored image settings", () => {
  // The real failure: a stale imagegen-config.json (e.g. the retired `quality`
  // key) makes getRuntimeImageGenConfig throw a ZodError on every read.
  function throwingGetConfig(): () => ImageGenConfig {
    const parsed = ImageGenSettingsSchema.safeParse({
      ...DEFAULT_IMAGE_GEN_SETTINGS,
      quality: "lightning",
    });
    if (parsed.success) throw new Error("expected the retired quality key to be rejected");
    return () => {
      throw parsed.error;
    };
  }

  it("starts the handler anyway and logs the reason without any settings values", () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    cleanups.push(() => consoleWarn.mockRestore());
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;

    const { stop } = harness(fetchImpl, 1_000, async () => undefined, throwingGetConfig());

    expect(stop).toBeTypeOf("function");
    const line = consoleWarn.mock.calls
      .map((call) => String(call[0]))
      .find((message) => message.includes("Handler started"));
    expect(line).toContain("image generation unconfigured");
    expect(line).toContain("invalid image generation settings");
    expect(line).toContain("unrecognized_keys: quality");
    expect(line).not.toContain("lightning");
  });

  it("fails each job as INVALID_PARAMS, never GPU_ERROR or an unhandled rejection", async () => {
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    cleanups.push(() => consoleWarn.mockRestore());
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    cleanups.push(() => consoleError.mockRestore());
    const unhandledRejection = vi.fn();
    process.on("unhandledRejection", unhandledRejection);
    cleanups.push(() => process.off("unhandledRejection", unhandledRejection));
    const fetchImpl = vi.fn(async () => pngResponse()) as typeof fetch;
    const { bus, store } = harness(fetchImpl, 1_000, async () => undefined, throwingGetConfig());
    const terminal = waitForTerminal(bus, "stale-settings");

    bus.publish("imagegen:requests", requestEvent("stale-settings"));

    const event = await terminal;
    expect(event.type).toBe("IMAGEGEN_ERROR");
    expect(event.payload).toMatchObject({
      requestId: "stale-settings",
      error:
        "Image generation settings are invalid (unrecognized_keys: quality); fix Settings → Image Gen",
      code: "INVALID_PARAMS",
    });
    expect((event.payload as { code?: string }).code).not.toBe("GPU_ERROR");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(store.get("stale-settings", SESSION_ID)?.error?.code).toBe("INVALID_PARAMS");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(unhandledRejection).not.toHaveBeenCalled();
    expect(
      consoleError.mock.calls.some((call) => String(call[0]).includes("Unhandled error"))
    ).toBe(false);
  });
});
