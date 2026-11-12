// @vitest-environment jsdom

import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useImageGen } from "../useImageGen";

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: Array<Record<string, unknown>> = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  receive(message: Record<string, unknown>): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  send(message: string): void {
    this.sent.push(JSON.parse(message) as Record<string, unknown>);
  }

  close(code = 1000): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code });
  }
}

function lastSocket(): FakeWebSocket {
  const socket = FakeWebSocket.instances.at(-1);
  if (!socket) throw new Error("expected a WebSocket");
  return socket;
}

beforeEach(() => {
  FakeWebSocket.instances = [];
  localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useImageGen recovery", () => {
  it("queries durable status on reload and accepts a missed completion", async () => {
    localStorage.setItem(
      "imagegen-pending-request",
      JSON.stringify({
        requestId: "restored-job",
        sessionId: "session-1",
        startedAt: Date.now(),
        totalSteps: 4,
      })
    );
    const { result } = renderHook(() => useImageGen("session-1"));
    const socket = lastSocket();

    act(() => socket.open());
    expect(socket.sent).toContainEqual({
      type: "IMAGEGEN_STATUS",
      channel: "imagegen:requests",
      payload: { requestId: "restored-job" },
    });

    act(() =>
      socket.receive({
        type: "IMAGEGEN_COMPLETE",
        payload: {
          requestId: "restored-job",
          imageUrl: "/api/media/session-1/restored.png",
          mediaId: "media-restored",
          width: 64,
          height: 64,
          seed: null,
          requestedSeed: 42,
          generationTimeMs: 12,
          provenance: {
            provider: "pixelgen",
            model: "stabilityai/sdxl",
            prompt: "a restored image",
            requestedSeed: 42,
            seed: null,
            requestedDimensions: { width: 128, height: 128 },
            outputDimensions: { width: 64, height: 64 },
            controls: { steps: 4, cfgScale: 1.5 },
            providerMetadata: { generationTimeMs: 12 },
          },
        },
      })
    );

    await waitFor(() => expect(result.current.isGenerating).toBe(false));
    expect(result.current.result).toMatchObject({
      imageUrl: "/api/media/session-1/restored.png",
      seed: null,
      requestedSeed: 42,
      provenance: {
        provider: "pixelgen",
        model: "stabilityai/sdxl",
        requestedSeed: 42,
        seed: null,
        outputDimensions: { width: 64, height: 64 },
        providerMetadata: { generationTimeMs: 12 },
      },
    });
    expect(localStorage.getItem("imagegen-pending-request")).toBeNull();
  });

  it("installs a deadline for newly submitted work and fails after status is missed", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useImageGen("session-1"));
    const socket = lastSocket();
    act(() => socket.open());

    act(() => {
      result.current.generate({ prompt: "a brass automaton" });
    });
    const request = socket.sent.find((message) => message.type === "IMAGEGEN_REQUEST");
    const requestId = (request?.payload as { requestId: string }).requestId;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * 1000 + 5 * 1000);
    });
    expect(socket.sent.at(-1)).toEqual({
      type: "IMAGEGEN_STATUS",
      channel: "imagegen:requests",
      payload: { requestId },
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 1000);
    });
    expect(result.current.isGenerating).toBe(false);
    expect(result.current.error).toMatchObject({ requestId, code: "TIMEOUT" });
  });

  it("keeps provenance pixelScale through the completion parse", async () => {
    const { result } = renderHook(() => useImageGen("session-1"));
    const socket = lastSocket();
    act(() => socket.open());
    let requestId = "";

    act(() => {
      requestId = result.current.generate({ prompt: "a pixel knight" }) ?? "";
    });

    act(() =>
      socket.receive({
        type: "IMAGEGEN_COMPLETE",
        payload: {
          requestId,
          imageUrl: "/api/media/session-1/knight.png",
          mediaId: "media-knight",
          width: 64,
          height: 64,
          seed: 7,
          generationTimeMs: 20,
          provenance: {
            provider: "pixelgen",
            model: "stabilityai/sdxl",
            prompt: "a pixel knight",
            requestedSeed: null,
            seed: 7,
            requestedDimensions: { width: 256, height: 256 },
            outputDimensions: { width: 64, height: 64 },
            controls: {
              steps: 4,
              cfgScale: 1.5,
              pixelCleanup: true,
              reducePalette: true,
              maxColors: 64,
              pixelUpscale: 4,
              pixelScale: 4,
            },
          },
        },
      })
    );

    await waitFor(() => expect(result.current.isGenerating).toBe(false));
    expect(result.current.result?.provenance?.controls).toEqual({
      steps: 4,
      cfgScale: 1.5,
      pixelCleanup: true,
      reducePalette: true,
      maxColors: 64,
      pixelUpscale: 4,
      pixelScale: 4,
    });
    expect(result.current.result?.provenance?.controls.pixelScale).toBe(4);
  });

  it("rejects a completion whose provenance controls carry an unknown key", async () => {
    const { result } = renderHook(() => useImageGen("session-1"));
    const socket = lastSocket();
    act(() => socket.open());
    let requestId = "";

    act(() => {
      requestId = result.current.generate({ prompt: "a pixel knight" }) ?? "";
    });

    act(() =>
      socket.receive({
        type: "IMAGEGEN_COMPLETE",
        payload: {
          requestId,
          imageUrl: "/api/media/session-1/knight.png",
          mediaId: "media-knight",
          width: 64,
          height: 64,
          seed: 7,
          generationTimeMs: 20,
          provenance: {
            provider: "pixelgen",
            model: "stabilityai/sdxl",
            prompt: "a pixel knight",
            requestedSeed: null,
            seed: 7,
            requestedDimensions: { width: 256, height: 256 },
            outputDimensions: { width: 64, height: 64 },
            controls: { steps: 4, upscaleFactor: 2 },
          },
        },
      })
    );

    // The strict controls schema fails the parse, so the message is ignored.
    expect(result.current.result).toBeNull();
    expect(result.current.isGenerating).toBe(true);
  });

  it("keeps recovery state until the server accepts cancellation", async () => {
    const { result } = renderHook(() => useImageGen("session-1"));
    const socket = lastSocket();
    act(() => socket.open());
    let requestId = "";

    act(() => {
      requestId = result.current.generate({ prompt: "a moonlit tower" }) ?? "";
      result.current.cancel();
    });
    expect(result.current.isGenerating).toBe(true);
    expect(localStorage.getItem("imagegen-pending-request")).not.toBe("null");

    act(() =>
      socket.receive({
        type: "IMAGEGEN_ERROR",
        payload: {
          requestId,
          error: "Image generation cancelled",
          code: "CANCELLED",
        },
      })
    );
    await waitFor(() => expect(result.current.isGenerating).toBe(false));
    expect(result.current.error?.code).toBe("CANCELLED");
    expect(localStorage.getItem("imagegen-pending-request")).toBeNull();
  });
});
