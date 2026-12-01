/**
 * worlds:backfill-scenes — drives the CLI entry point in-process against a
 * real temp mythx.db and world-media dir, with only the image provider's
 * network replaced by a stubbed fetch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  closeSqliteConnections,
  getDb,
  SqliteWorldPackManager,
  WorldMediaManager,
} from "@mythxengine/storage";
import { main, parseCli } from "../backfill-world-scenes";

const PACK_ID = "world:fixture";
const pack = {
  meta: { id: PACK_ID, name: "Fixture" },
  locations: {
    harbor: { id: "harbor", name: "Harbor", description: "A quiet harbor." },
    market: { id: "market", name: "Market", description: "A loud market." },
    tower: { id: "tower", name: "Tower", description: "A leaning tower." },
  },
};

const png = Buffer.alloc(24);
Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png);
png.write("IHDR", 12, "ascii");
png.writeUInt32BE(64, 16);
png.writeUInt32BE(64, 20);

const fetchMock = vi.fn<typeof fetch>();
let root: string;
let dataDir: string;
let logs: string[];
let errors: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  root = await mkdtemp(join(tmpdir(), "mythx-backfill-scenes-"));
  dataDir = join(root, "data");
  await mkdir(dataDir, { recursive: true });
  for (const key of ["PIXELGEN_URL", "IMAGE_API_URL", "IMAGE_API_KEY", "IMAGE_MODEL"]) {
    vi.stubEnv(key, "");
  }
  vi.stubEnv("MYTHX_DB_PATH", "");
  vi.stubEnv("RPG_LLM_CONFIG", join(root, "llm-config.json"));
  vi.stubEnv("RPG_MCP_DATA_DIR", dataDir);
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockImplementation(async () => new Response(png));
  logs = [];
  errors = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void logs.push(a.join(" ")));
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a.join(" ")));
});

afterEach(async () => {
  closeSqliteConnections();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

/** Install the 3-location pack; `harbor` already has accepted scene art. */
async function seedWorld() {
  const db = getDb(join(dataDir, "mythx.db"));
  await new SqliteWorldPackManager(db).save(PACK_ID, pack);
  await new WorldMediaManager(dataDir).save(
    PACK_ID,
    {
      id: "existing-harbor",
      filename: "location_existing-harbor.png",
      mimeType: "image/png",
      entityType: "location",
      entityId: "harbor",
      role: "scene",
      sizeBytes: png.byteLength,
      createdAt: new Date().toISOString(),
    },
    png
  );
}

async function manifestEntries() {
  const raw = await readFile(join(dataDir, "worlds", PACK_ID, "media", "manifest.json"), "utf8");
  return (JSON.parse(raw) as { entries: Array<{ entityId: string; role: string }> }).entries;
}

describe("worlds:backfill-scenes", () => {
  it("generates the missing location art, keeps the cached one, and exits 0", async () => {
    await seedWorld();
    vi.stubEnv("PIXELGEN_URL", "http://fake-provider");

    const code = await main([], root);

    expect(code).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([url]) => url === "http://fake-provider/generate")).toBe(
      true
    );
    expect(logs).toContain(`[${PACK_ID}] generated 2, cached 1, failed 0`);
    const entries = await manifestEntries();
    expect(entries.map((e) => e.entityId).sort()).toEqual(["harbor", "market", "tower"]);
    expect(entries.every((e) => e.role === "scene")).toBe(true);
  });

  it("reports failed ids and exits non-zero when art is still missing", async () => {
    await seedWorld();
    vi.stubEnv("PIXELGEN_URL", "http://fake-provider");
    fetchMock.mockImplementation(async () => new Response("boom", { status: 500 }));

    const code = await main(["--world", PACK_ID], root);

    expect(code).toBe(1);
    expect(logs).toContain(`[${PACK_ID}] generated 0, cached 1, failed 2`);
    expect(logs).toContain(`[${PACK_ID}]   failed: market, tower`);
    expect(errors.join("\n")).toContain("still missing scene art: market, tower");
  });

  it("exits non-zero with no image provider before touching any world", async () => {
    const code = await main([], root);

    expect(code).toBe(1);
    expect(errors.join("\n")).toContain("No image provider configured");
    expect(fetchMock).not.toHaveBeenCalled();
    // The database was never opened (opening would have created it).
    expect(existsSync(join(dataDir, "mythx.db"))).toBe(false);
    expect(logs).toEqual([]);
  });

  it("--dry-run generates nothing and lists the missing location ids", async () => {
    await seedWorld();

    const code = await main(["--dry-run"], root);

    expect(code).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logs).toContain(`[${PACK_ID}] 2 of 3 location(s) missing scene art: market, tower`);
    expect(await manifestEntries()).toHaveLength(1);
  });

  it("fails for an unknown --world", async () => {
    await seedWorld();
    vi.stubEnv("PIXELGEN_URL", "http://fake-provider");

    expect(await main(["--world", "world:nope"], root)).toBe(1);
    expect(errors.join("\n")).toContain("World pack not found: world:nope");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("parses flags strictly", () => {
    expect(parseCli(["--world=world:a", "--dry-run"])).toEqual({ world: "world:a", dryRun: true });
    expect(parseCli(["--world"])).toEqual({ error: "--world needs a pack id" });
    expect(parseCli(["--bogus"])).toEqual({ error: "Unknown argument: --bogus" });
  });
});
