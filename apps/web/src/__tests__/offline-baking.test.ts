import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { closeSqliteConnections } from "@mythxengine/storage";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), handler: vi.fn() }));
vi.mock("@mythxengine/agents", () => ({
  createWorldGenWorkflow: () => ({ invoke: mocks.invoke }),
}));
vi.mock("@mythxengine/tools", async (original) => {
  const actual = await original<typeof import("@mythxengine/tools")>();
  mocks.handler.mockImplementation(actual.generateWorldImagesTool.handler);
  return {
    ...actual,
    generateWorldImagesTool: { ...actual.generateWorldImagesTool, handler: mocks.handler },
  };
});

// Exercise each CLI's exported entry point with real files and provider client.
// Only the paid world model and network are replaced; bulk image tools remain real.
import { main as bake } from "../../../../scripts/bake-pack";
import { main as generate } from "../../../../scripts/generate-bundled-packs";

let root: string;
let bundle: string;
const pack = {
  meta: { id: "world:fixture", name: "Fixture" },
  archetypes: { scout: { id: "scout", name: "Scout", description: "A hooded scout." } },
  locations: { harbor: { id: "harbor", name: "Harbor", description: "A quiet harbor." } },
};
const png = Buffer.alloc(24);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
png.write("IHDR", 12, "ascii");
png.writeUInt32BE(64, 16);
png.writeUInt32BE(64, 20);
const fetchMock = vi.fn<typeof fetch>();
beforeEach(async () => {
  vi.clearAllMocks();
  root = await mkdtemp(join(tmpdir(), "mythx-offline-baking-"));
  bundle = join(root, "packages/mcp-server/bundled-packs");
  await mkdir(join(bundle, "staging/fixture"), { recursive: true });
  await mkdir(join(bundle, "seeds"), { recursive: true });
  await writeFile(join(bundle, "staging/fixture/draft.world.json"), JSON.stringify(pack));
  await writeFile(join(bundle, "seeds/fixture.seed.md"), "A synthetic world.");
  await writeFile(
    join(bundle, "manifest.json"),
    JSON.stringify({
      version: "1",
      generatedAt: null,
      packs: [
        {
          id: "world:fixture",
          slug: "fixture",
          name: "Fixture",
          tier: "small",
          seedFile: "seeds/fixture.seed.md",
          packFile: "packs/fixture.world.json",
        },
      ],
    })
  );
  for (const key of [
    "PIXELGEN_URL",
    "IMAGE_API_URL",
    "IMAGE_API_KEY",
    "IMAGE_MODEL",
    "RPG_LLM_CONFIG",
    "MYTHX_DB_PATH",
  ])
    vi.stubEnv(key, "");
  vi.stubEnv("RPG_MCP_DATA_DIR", join(root, "operator-data"));
  vi.stubEnv("OPENAI_API_KEY", "synthetic-only");
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async (url) =>
    String(url).endsWith("/v1/images/generations")
      ? new Response(JSON.stringify({ data: [{ b64_json: png.toString("base64") }] }))
      : new Response(png)
  );
  mocks.invoke.mockResolvedValue({ phase: "complete", worldPack: pack });
});
afterEach(async () => {
  closeSqliteConnections();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

async function settings() {
  await mkdir(join(root, "operator-data"), { recursive: true });
  await writeFile(
    join(root, "operator-data/imagegen-config.json"),
    JSON.stringify({
      pixelgenUrl: "http://settings-fixture:7863",
      steps: 7,
      cfgScale: 2,
      quality: "standard",
      pixelCleanup: false,
      upscaleFactor: 2,
    })
  );
}

describe("offline image baking provider contract", () => {
  it("bakes the draft with operator settings and embeds the returned image bytes", async () => {
    await settings();
    vi.stubEnv("IMAGE_API_URL", "http://ignored-env-fixture");
    await bake(["--slug", "fixture", "--entity-types", "archetypes"], root);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://settings-fixture:7863/generate");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      steps: 7,
      cfg_scale: 2,
      pixel_cleanup: false,
      upscale_factor: 2,
    });
    const output = JSON.parse(await readFile(join(bundle, "packs/fixture.world.json"), "utf8"));
    expect(output.archetypes.scout.imageUrl).toBe(
      `data:image/png;base64,${png.toString("base64")}`
    );
  });

  it("passes API operator configuration and all schema-default entity types through the real bulk tool", async () => {
    vi.stubEnv("IMAGE_API_URL", "http://api-fixture");
    vi.stubEnv("IMAGE_API_KEY", "synthetic-image-key");
    vi.stubEnv("IMAGE_MODEL", "fixture-model");
    await generate(["--slug", "fixture"], root);
    expect(mocks.invoke).toHaveBeenCalledOnce();
    expect(mocks.handler.mock.calls[0][0]).toEqual({
      packId: "world:fixture",
      entityTypes: ["archetype", "npc", "monster", "location", "item", "faction"],
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe("http://api-fixture/v1/images/generations");
      expect(init?.headers).toMatchObject({ Authorization: "Bearer synthetic-image-key" });
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: "fixture-model" });
    }
    const manifest = JSON.parse(
      await readFile(join(root, "operator-data/worlds/world:fixture/media/manifest.json"), "utf8")
    );
    expect(manifest.entries).toHaveLength(2);
  });

  it("supports direct PIXELGEN_URL without saved settings", async () => {
    vi.stubEnv("PIXELGEN_URL", "http://direct-fixture");
    await bake(["--slug", "fixture"], root);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([url]) => url === "http://direct-fixture/generate")).toBe(
      true
    );
  });

  it.each(["bake", "generate"])(
    "%s rejects missing configuration before provider/model work or publication",
    async (script) => {
      const before = await readFile(join(bundle, "manifest.json"), "utf8");
      await expect(
        (script === "bake" ? bake : generate)(["--slug", "fixture"], root)
      ).rejects.toThrow("No image provider configured");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mocks.invoke).not.toHaveBeenCalled();
      expect(await readFile(join(bundle, "manifest.json"), "utf8")).toBe(before);
    }
  );

  it("allows dry-run and text-only generation with no image configuration", async () => {
    await bake(["--slug", "fixture", "--dry-run"], root);
    expect(fetchMock).not.toHaveBeenCalled();
    await generate(["--slug", "fixture", "--skip-images"], root);
    expect(mocks.invoke).toHaveBeenCalledOnce();
    expect(mocks.handler).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
