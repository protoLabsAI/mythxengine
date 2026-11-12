/**
 * The image client takes its provider from the caller on every call and
 * reads no environment (#735). It used to read PIXELGEN_URL / IMAGE_API_URL
 * once at import, so the URL a player set in Settings never reached scene
 * art, portraits or item art.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImageGenConfig } from "@mythxengine/types";
import {
  callPixelgen,
  DEFAULT_PIXEL_SCALE,
  generateAndSave,
  ImageGenHttpError,
  ImageGenUnavailableError,
} from "../pixelgen-client.js";

function png(width: number, height: number): Buffer {
  const data = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(data);
  data.write("IHDR", 12, "ascii");
  data.writeUInt32BE(width, 16);
  data.writeUInt32BE(height, 20);
  return data;
}

const PNG = png(96, 64);

function config(overrides: Partial<ImageGenConfig> = {}): ImageGenConfig {
  return {
    imagesApi: null,
    pixelgenUrl: "http://settings-host:7863",
    steps: 6,
    cfgScale: 2,
    pixelCleanup: false,
    upscaleFactor: 2,
    ...overrides,
  };
}

interface Call {
  url: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}
let calls: Call[];

beforeEach(() => {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init: RequestInit = {}) => {
      calls.push({
        url: String(url),
        body: JSON.parse(String(init.body)),
        headers: init.headers as Record<string, string>,
      });
      if (String(url).endsWith("/v1/images/generations")) {
        return Response.json({
          created: 1_725_000_000,
          data: [{ b64_json: PNG.toString("base64") }],
        });
      }
      return new Response(PNG, {
        headers: {
          "X-Seed": "42",
          "X-Generation-Time-Ms": "250",
          "X-Model": "stabilityai/sdxl",
          "X-Native-Size": "24x16",
          "X-Palette-Colors": "32",
          "X-Cleanup-Time-Ms": "4.5",
        },
      });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const params = { prompt: "a rain-slick quay", width: 64, height: 64 };

describe("callPixelgen", () => {
  it("sends the request to the configured pixelgen server with its settings", async () => {
    const result = await callPixelgen(params, config());

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://settings-host:7863/generate");
    expect(calls[0].body).toMatchObject({
      steps: 6,
      cfg_scale: 2,
      pixel_cleanup: false,
      upscale_factor: 2,
    });
    expect(result.seed).toBe(42);
    expect(result).toMatchObject({ width: 96, height: 64, requestedSeed: null });
    expect(result.provenance).toMatchObject({
      provider: "pixelgen",
      model: "stabilityai/sdxl",
      requestedDimensions: { width: 64, height: 64 },
      outputDimensions: { width: 96, height: 64 },
      providerMetadata: {
        nativeDimensions: { width: 24, height: 16 },
        paletteColors: 32,
        cleanupTimeMs: 4.5,
      },
    });
  });

  it("lets a per-call param override the configured setting", async () => {
    await callPixelgen({ ...params, steps: 10, pixelUpscale: 8 }, config());

    expect(calls[0].body).toMatchObject({ steps: 10, upscale_factor: 8, cfg_scale: 2 });
  });

  it("matches the pixel scale to the upscale factor so output keeps the requested size", async () => {
    const result = await callPixelgen({ ...params, pixelCleanup: true, pixelUpscale: 4 }, config());

    expect(calls[0].body).toMatchObject({ upscale_factor: 4, pixel_scale: 4 });
    expect(result.provenance.controls).toMatchObject({ pixelUpscale: 4, pixelScale: 4 });
  });

  it("lets a per-call pixel scale override the default", async () => {
    await callPixelgen({ ...params, pixelCleanup: true, pixelUpscale: 4, pixelScale: 3 }, config());

    expect(calls[0].body).toMatchObject({ upscale_factor: 4, pixel_scale: 3 });
  });

  it("keeps cleanup working at upscale 1 by falling back to the fixed cell size", async () => {
    // A cell size of 1 would mean "downscale by 1" — cleanup would do nothing.
    const result = await callPixelgen({ ...params, pixelCleanup: true, pixelUpscale: 1 }, config());

    expect(DEFAULT_PIXEL_SCALE).toBe(4);
    expect(calls[0].body).toMatchObject({ upscale_factor: 1, pixel_scale: 4 });
    expect(result.provenance.controls).toMatchObject({ pixelUpscale: 1, pixelScale: 4 });
  });

  it("applies the fixed cell size when the configured upscale factor is 1", async () => {
    await callPixelgen(params, config({ upscaleFactor: 1 }));

    expect(calls[0].body).toMatchObject({ upscale_factor: 1, pixel_scale: 4 });
  });

  it("lets an explicit pixel scale win even at upscale 1", async () => {
    await callPixelgen({ ...params, pixelCleanup: true, pixelUpscale: 1, pixelScale: 2 }, config());

    expect(calls[0].body).toMatchObject({ upscale_factor: 1, pixel_scale: 2 });
  });

  it("drops negative provider metrics before they can enter persisted provenance", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(PNG, {
            headers: {
              "X-Generation-Time-Ms": "-250",
              "X-Cleanup-Time-Ms": "-4.5",
              "X-Palette-Colors": "-32",
            },
          })
      )
    );

    const result = await callPixelgen(params, config());

    expect(result.generationTimeMs).toBe(0);
    expect(result.provenance.providerMetadata).toBeUndefined();
  });

  it("reports Images API seed metadata as unknown and omits unsupported controls", async () => {
    const result = await callPixelgen(
      {
        ...params,
        seed: 123,
        negativePrompt: "fog",
        steps: 20,
        cfgScale: 7,
        pixelCleanup: true,
        reducePalette: true,
        maxColors: 16,
        pixelUpscale: 4,
      },
      config({ imagesApi: { url: "http://gateway", apiKey: "sk-test", model: "pixel-xl" } })
    );

    expect(calls[0].url).toBe("http://gateway/v1/images/generations");
    expect(calls[0].headers.Authorization).toBe("Bearer sk-test");
    expect(calls[0].body).toMatchObject({ model: "pixel-xl", size: "64x64" });
    expect(calls[0].body).not.toHaveProperty("seed");
    expect(calls[0].body).not.toHaveProperty("negative_prompt");
    expect(result).toMatchObject({ seed: null, requestedSeed: 123, width: 96, height: 64 });
    expect(result.provenance).toMatchObject({
      provider: "images-api",
      model: "pixel-xl",
      requestedSeed: 123,
      seed: null,
      controls: {},
      providerMetadata: { providerCreatedAt: 1_725_000_000 },
    });
  });

  it("omits an unmeasured generation time on the Images API path instead of reporting 0", async () => {
    const result = await callPixelgen(
      params,
      config({ imagesApi: { url: "http://gateway", apiKey: "sk-test", model: "pixel-xl" } })
    );

    // The OpenAI-compatible protocol reports no timing metadata; absent
    // means "not measured" — 0 would read as "instant" to #873's spans.
    expect(result).not.toHaveProperty("generationTimeMs");
  });

  it("refuses to guess a host when nothing is configured", async () => {
    await expect(callPixelgen(params, config({ pixelgenUrl: null }))).rejects.toBeInstanceOf(
      ImageGenUnavailableError
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports a non-OK answer with its status, from either provider", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("model not loaded", { status: 500 }))
    );

    const pixelgen = callPixelgen(params, config());
    await expect(pixelgen).rejects.toBeInstanceOf(ImageGenHttpError);
    await expect(pixelgen).rejects.toMatchObject({ status: 500 });

    const gateway = callPixelgen(
      params,
      config({ imagesApi: { url: "http://gateway", apiKey: "k", model: "m" } })
    );
    await expect(gateway).rejects.toMatchObject({ status: 500 });
  });

  it("gives up when the caller's timeout runs out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string | URL, init: RequestInit = {}) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          })
      )
    );

    await expect(callPixelgen(params, config(), 5)).rejects.toThrow("aborted");
  });

  it("ignores the environment entirely — the config is its only input", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://env-pixelgen:1");
    vi.stubEnv("IMAGE_API_URL", "http://env-gateway");

    await callPixelgen(params, config());

    expect(calls.map((c) => c.url)).toEqual(["http://settings-host:7863/generate"]);
  });
});

describe("generateAndSave", () => {
  it("refuses when the caller has no provider resolver", async () => {
    await expect(generateAndSave({ ...params, sessionId: "s" }, {})).rejects.toBeInstanceOf(
      ImageGenUnavailableError
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("resolves the provider on every call, so a Settings change applies to the next image", async () => {
    let url = "http://first:1";
    const imageGen = vi.fn(() => config({ pixelgenUrl: url }));

    await generateAndSave({ ...params, sessionId: "s" }, { imageGen });
    url = "http://second:2";
    await generateAndSave({ ...params, sessionId: "s" }, { imageGen });

    expect(calls.map((c) => c.url)).toEqual([
      "http://first:1/generate",
      "http://second:2/generate",
    ]);
    expect(imageGen).toHaveBeenCalledTimes(2);
  });

  it("persists measured dimensions and full provenance in a schema-valid manifest entry", async () => {
    const save = vi.fn(async (_sessionId: string, _entry: unknown, _data: Buffer) => "saved");

    const result = await generateAndSave(
      {
        ...params,
        sessionId: "s",
        seed: 77,
        negativePrompt: "blur",
        entityType: "npc",
        entityId: "captain",
        imageRole: "portrait",
      },
      { imageGen: () => config(), sessionMedia: { save } }
    );

    expect(result).toMatchObject({ width: 96, height: 64, seed: 42, requestedSeed: 77 });
    const entry = save.mock.calls[0][1];
    expect(entry).toMatchObject({
      width: 96,
      height: 64,
      generation: {
        provider: "pixelgen",
        prompt: params.prompt,
        requestedSeed: 77,
        seed: 42,
        requestedDimensions: { width: 64, height: 64 },
        outputDimensions: { width: 96, height: 64 },
      },
    });
  });
});
