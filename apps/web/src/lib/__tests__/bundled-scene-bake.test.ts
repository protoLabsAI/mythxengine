/**
 * Background location scene-art bake for the bundled worlds.
 *
 * Drives the real first-run import and the real Settings → Image Gen route
 * against a temp mythx.db + world-media dir and a temp bundled-packs dir. Only
 * the image provider's network is replaced, by a stubbed fetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { closeSqliteConnections } from "@mythxengine/storage";

const PACK_ID = "world:bundled-fixture";
const COLD_SALVAGE = resolve(
  __dirname,
  "../../../../../packages/mcp-server/bundled-packs/packs/cold-salvage.world.json"
);

const png = Buffer.alloc(24);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
png.write("IHDR", 12, "ascii");
png.writeUInt32BE(64, 16);
png.writeUInt32BE(64, 20);

const fetchMock = vi.fn<typeof fetch>();
let root: string;
let dataDir: string;
let bundleDir: string;
let locationIds: string[];

/** A real bundled pack trimmed to two locations with no art. */
async function writeBundle() {
  const pack = JSON.parse(await readFile(COLD_SALVAGE, "utf8")) as {
    meta: { id: string };
    locations: Record<string, Record<string, unknown>>;
  };
  pack.meta.id = PACK_ID;
  const kept = Object.entries(pack.locations).slice(0, 2);
  pack.locations = Object.fromEntries(
    kept.map(([id, loc]) => {
      const { imageUrl: _imageUrl, images: _images, ...rest } = loc;
      return [id, rest];
    })
  );
  locationIds = kept.map(([id]) => id).sort();
  await mkdir(join(bundleDir, "packs"), { recursive: true });
  await writeFile(join(bundleDir, "packs", "fixture.world.json"), JSON.stringify(pack));
  await writeFile(
    join(bundleDir, "manifest.json"),
    JSON.stringify({
      version: "0.1.0",
      packs: [
        { id: PACK_ID, slug: "fixture", name: "Fixture", packFile: "packs/fixture.world.json" },
      ],
    })
  );
}

async function sceneEntries(): Promise<string[]> {
  const path = join(dataDir, "worlds", PACK_ID, "media", "manifest.json");
  if (!existsSync(path)) return [];
  const raw = await readFile(path, "utf8");
  return (JSON.parse(raw) as { entries: Array<{ entityId: string; role: string }> }).entries
    .filter((e) => e.role === "scene")
    .map((e) => e.entityId)
    .sort();
}

/** A fetch that holds every response until `release()` is called. */
function holdFetch() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  fetchMock.mockImplementation(async () => {
    await gate;
    return new Response(png);
  });
  return release;
}

async function loadModules() {
  const importer = await import("../bundled-packs-import");
  const bake = await import("../bundled-scene-bake");
  return { ...importer, ...bake };
}

async function waitForBakeToSettle(isRunning: () => boolean) {
  await vi.waitFor(() => expect(isRunning()).toBe(false), { timeout: 10_000 });
}

beforeEach(async () => {
  vi.resetModules();
  fetchMock.mockReset();
  root = await mkdtemp(join(tmpdir(), "mythx-bundled-bake-"));
  dataDir = join(root, "data");
  bundleDir = join(root, "bundle");
  await mkdir(dataDir, { recursive: true });
  for (const key of ["PIXELGEN_URL", "IMAGE_API_URL", "IMAGE_API_KEY", "IMAGE_MODEL"]) {
    vi.stubEnv(key, "");
  }
  vi.stubEnv("RPG_MCP_DATA_DIR", dataDir);
  vi.stubEnv("BUNDLED_PACKS_DIR", bundleDir);
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await writeBundle();
});

afterEach(async () => {
  closeSqliteConnections();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

describe("bundled scene-art bake after import", () => {
  it("generates both artless locations in the background without holding startup", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://fake-provider");
    const release = holdFetch();
    const { importBundledPacks, isBundledSceneBakeRunning } = await loadModules();

    // Startup returns while the provider is still holding every image.
    await importBundledPacks();
    expect(isBundledSceneBakeRunning()).toBe(true);
    expect(await sceneEntries()).toEqual([]);

    release();
    await waitForBakeToSettle(isBundledSceneBakeRunning);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([url]) => url === "http://fake-provider/generate")).toBe(
      true
    );
    expect(await sceneEntries()).toEqual(locationIds);
  });

  it("generates nothing and does not throw with no provider configured", async () => {
    const { importBundledPacks, isBundledSceneBakeRunning, startBundledSceneBake } =
      await loadModules();

    await expect(importBundledPacks()).resolves.toBeUndefined();
    expect(isBundledSceneBakeRunning()).toBe(false);
    expect(startBundledSceneBake()).toBeNull();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(await sceneEntries()).toEqual([]);
    // The world itself still imported.
    const { getWorldPackManager } = await import("../sqlite-tool-context");
    expect(await getWorldPackManager().list()).toContain(PACK_ID);
  });

  it("a failing provider is logged, not thrown, and the bake settles", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://fake-provider");
    fetchMock.mockRejectedValue(new Error("connection refused"));
    const { importBundledPacks, isBundledSceneBakeRunning } = await loadModules();

    await expect(importBundledPacks()).resolves.toBeUndefined();
    await waitForBakeToSettle(isBundledSceneBakeRunning);
    expect(await sceneEntries()).toEqual([]);
  });
});

describe("bundled scene-art bake after saving image settings", () => {
  function settingsRequest(pixelgenUrl: string) {
    return new Request("http://localhost/api/config/imagegen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        pixelgenUrl,
        steps: 4,
        cfgScale: 1.5,
        pixelCleanup: true,
        upscaleFactor: 1,
      }),
    });
  }

  it("starts one bake on save with a pixelgenUrl; a second save while it runs starts none", async () => {
    // The world was imported earlier, before any provider existed.
    const { importBundledPacks, isBundledSceneBakeRunning } = await loadModules();
    await importBundledPacks();
    expect(fetchMock).not.toHaveBeenCalled();

    const release = holdFetch();
    const { POST } = await import("@/app/api/config/imagegen/route");

    const first = await POST(settingsRequest("http://fake-provider"));
    expect(first.status).toBe(200);
    expect(isBundledSceneBakeRunning()).toBe(true);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    const second = await POST(settingsRequest("http://fake-provider"));
    expect(second.status).toBe(200);

    release();
    await waitForBakeToSettle(isBundledSceneBakeRunning);

    // One bake: each artless location was generated exactly once.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await sceneEntries()).toEqual(locationIds);
  });

  it("saving with an empty pixelgenUrl starts no bake", async () => {
    const { importBundledPacks, isBundledSceneBakeRunning } = await loadModules();
    await importBundledPacks();
    const { POST } = await import("@/app/api/config/imagegen/route");

    const res = await POST(settingsRequest(""));
    expect(res.status).toBe(200);
    expect(isBundledSceneBakeRunning()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
