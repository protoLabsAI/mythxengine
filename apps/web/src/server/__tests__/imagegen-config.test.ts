/**
 * Settings → Image Gen is persisted and read per call (#735).
 *
 * It used to live in a module-level variable. Next bundles route handlers
 * separately and the job handler runs in server.ts's own module graph, so
 * only the module instance that received the POST ever saw the value. The
 * "fresh module instance" test below is that failure, reproduced.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { closeSqliteConnections } from "@mythxengine/storage";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mythx-imagegen-config-"));
  vi.stubEnv("RPG_MCP_DATA_DIR", dir);
  vi.stubEnv("MYTHX_DB_PATH", join(dir, "mythx.db"));
  vi.stubEnv("PIXELGEN_URL", "");
  vi.stubEnv("IMAGE_API_URL", "");
  vi.resetModules();
});

afterEach(() => {
  closeSqliteConnections();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

const load = () => import("../imagegen-config");
const file = () => join(dir, "imagegen-config.json");

const SETTINGS = {
  pixelgenUrl: "http://player-box:7863",
  steps: 6,
  cfgScale: 2,
  pixelCleanup: false,
  upscaleFactor: 2,
} as const;

describe("image generation settings", () => {
  it("resolves to no provider when nothing is configured — there is no default host", async () => {
    const { getRuntimeImageGenConfig } = await load();
    expect(getRuntimeImageGenConfig()).toMatchObject({ pixelgenUrl: null, imagesApi: null });
  });

  it("survives into a fresh module instance, the way another bundle or server.ts sees it", async () => {
    const writer = await load();
    await writer.saveImageGenSettings(SETTINGS);

    vi.resetModules();
    const reader = await load();

    expect(reader.getRuntimeImageGenConfig()).toMatchObject({
      pixelgenUrl: "http://player-box:7863",
      steps: 6,
    });
  });

  it("reads the file on every call instead of caching it", async () => {
    const { getRuntimeImageGenConfig } = await load();
    expect(getRuntimeImageGenConfig().pixelgenUrl).toBeNull();

    writeFileSync(file(), JSON.stringify(SETTINGS));

    expect(getRuntimeImageGenConfig().pixelgenUrl).toBe("http://player-box:7863");
  });

  it("accepts and strips the retired quality preset from saved settings", async () => {
    writeFileSync(file(), JSON.stringify({ ...SETTINGS, quality: "standard" }));
    const { readImageGenSettings, getRuntimeImageGenConfig } = await load();

    expect(readImageGenSettings()).toEqual(SETTINGS);
    expect(getRuntimeImageGenConfig()).not.toHaveProperty("quality");
  });

  it("lets the player's Settings URL win over the environment", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://env-pixelgen:1");
    vi.stubEnv("IMAGE_API_URL", "http://env-gateway");
    const { saveImageGenSettings, getRuntimeImageGenConfig } = await load();

    await saveImageGenSettings(SETTINGS);

    expect(getRuntimeImageGenConfig()).toMatchObject({
      pixelgenUrl: "http://player-box:7863",
      imagesApi: null,
    });
  });

  it("falls back to the environment when Settings has no URL", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://env-pixelgen:1");
    vi.stubEnv("IMAGE_API_URL", "http://env-gateway");
    vi.stubEnv("IMAGE_API_KEY", "sk-env");
    vi.stubEnv("IMAGE_MODEL", "pixel-env");
    const { getRuntimeImageGenConfig } = await load();

    expect(getRuntimeImageGenConfig()).toMatchObject({
      imagesApi: { url: "http://env-gateway", apiKey: "sk-env", model: "pixel-env" },
      pixelgenUrl: "http://env-pixelgen:1",
    });
  });

  it("surfaces Images API identity and excludes controls its protocol does not accept", async () => {
    vi.stubEnv("IMAGE_API_URL", "http://env-gateway");
    vi.stubEnv("IMAGE_MODEL", "pixel-env");
    const { getRuntimeImageGenCapabilities } = await load();

    expect(getRuntimeImageGenCapabilities()).toEqual({
      provider: "images-api",
      model: "pixel-env",
      controls: {
        negativePrompt: false,
        seed: false,
        steps: false,
        cfgScale: false,
        pixelCleanup: false,
        reducePalette: false,
        maxColors: false,
        pixelUpscale: false,
        img2img: false,
      },
    });
  });

  it("refuses a stored file that no longer matches the schema", async () => {
    writeFileSync(file(), JSON.stringify({ pixelgenUrl: 42 }));
    const { getRuntimeImageGenConfig } = await load();

    expect(() => getRuntimeImageGenConfig()).toThrow();
  });
});

describe("POST /api/config/imagegen", () => {
  const post = async (body: unknown) => {
    const { POST } = await import("@/app/api/config/imagegen/route");
    return POST(
      new Request("http://t/api/config/imagegen", { method: "POST", body: JSON.stringify(body) })
    );
  };

  it("persists a valid slice, and GET returns it", async () => {
    const res = await post(SETTINGS);

    expect(res.status).toBe(200);
    expect(JSON.parse(readFileSync(file(), "utf-8"))).toEqual(SETTINGS);
    const { GET } = await import("@/app/api/config/imagegen/route");
    expect(await (await GET(new Request("http://t/api/config/imagegen"))).json()).toMatchObject({
      ...SETTINGS,
      runtime: {
        provider: "pixelgen",
        controls: { steps: true, cfgScale: true, pixelCleanup: true, pixelUpscale: true },
      },
    });
  });

  it("reports the environment fallback for an unsaved blank URL edit", async () => {
    vi.stubEnv("IMAGE_API_URL", "http://env-gateway");
    vi.stubEnv("IMAGE_MODEL", "pixel-env");
    await post(SETTINGS);
    const { GET } = await import("@/app/api/config/imagegen/route");

    const response = await GET(new Request("http://t/api/config/imagegen?pixelgenUrl="));

    expect(await response.json()).toMatchObject({
      pixelgenUrl: SETTINGS.pixelgenUrl,
      runtime: { provider: "images-api", model: "pixel-env", controls: { steps: false } },
    });
  });

  it("accepts an empty URL, meaning 'use the environment'", async () => {
    expect((await post({ ...SETTINGS, pixelgenUrl: "" })).status).toBe(200);
  });

  const { steps: _omitted, ...missingSteps } = SETTINGS;
  it.each([
    ["a URL that is not one", { ...SETTINGS, pixelgenUrl: "not a url" }],
    ["an unknown field", { ...SETTINGS, surprise: true }],
    ["a missing field", missingSteps],
  ])("rejects %s with 400 and writes nothing", async (_label, body) => {
    const res = await post(body);

    expect(res.status).toBe(400);
    expect(existsSync(file())).toBe(false);
  });
});

describe("the web tool context", () => {
  it("hands image tools the persisted Settings provider", async () => {
    const { saveImageGenSettings } = await load();
    await saveImageGenSettings(SETTINGS);
    const { createSqliteToolContext } = await import("@/lib/sqlite-tool-context");

    expect(createSqliteToolContext().imageGen?.()).toMatchObject({
      pixelgenUrl: "http://player-box:7863",
    });
  });
});
