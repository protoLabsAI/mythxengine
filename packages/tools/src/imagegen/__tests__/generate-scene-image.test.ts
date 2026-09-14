/**
 * #735's acceptance: a URL the player configured must reach the scene-art
 * request. Frame scene art calls this handler directly (the skill gate is a
 * dispatcher concern), so the test does too.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptySession, type ToolContext } from "@mythxengine/types";
import { GenerateSceneImageInputSchema, generateSceneImageTool } from "../generate-scene-image.js";

const PNG = Buffer.alloc(24);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(PNG);
PNG.write("IHDR", 12, "ascii");
PNG.writeUInt32BE(1024, 16);
PNG.writeUInt32BE(768, 20);

afterEach(() => {
  vi.unstubAllGlobals();
});

function ctxFor(imageGen?: ToolContext["imageGen"]): ToolContext {
  const session = createEmptySession("scene-art", "Scene art");
  return {
    sessions: { get: vi.fn(async () => session) },
    worldPacks: { get: vi.fn(async () => null) },
    sessionMedia: { save: vi.fn(async () => {}) },
    ...(imageGen ? { imageGen } : {}),
  } as unknown as ToolContext;
}

const input = GenerateSceneImageInputSchema.parse({
  sessionId: "scene-art",
  prompt: "a rain-slick quay at dusk",
});

describe("generate_scene_image", () => {
  it("sends scene art to the image service the player configured", async () => {
    const requested: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        requested.push(String(url));
        return new Response(PNG, { headers: { "X-Seed": "7" } });
      })
    );

    const out = await generateSceneImageTool.handler(
      input,
      ctxFor(() => ({
        imagesApi: null,
        pixelgenUrl: "http://player-configured:7863",
        steps: 4,
        cfgScale: 1.5,
        quality: "lightning",
        pixelCleanup: true,
        upscaleFactor: 4,
      }))
    );

    expect(requested).toEqual(["http://player-configured:7863/generate"]);
    expect(out.imageUrl).toMatch(/^\/api\/media\/scene-art\/scene_/);
  });

  it("returns no image, and makes no request, when nothing is configured", async () => {
    vi.stubGlobal("fetch", vi.fn());

    const out = await generateSceneImageTool.handler(input, ctxFor());

    expect(out.imageUrl).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
