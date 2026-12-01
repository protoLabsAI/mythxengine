/**
 * The bundle ships one demo world for now: Cold Salvage. These tests pin
 * the manifest and the on-disk packs/ and seeds/ directories to that single
 * world, so a pack added or dropped without its manifest entry (or the
 * reverse) fails here instead of at first-run import.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";

const BUNDLE_DIR = join(__dirname, "..", "..", "bundled-packs");

type ManifestEntry = { id: string; slug: string; seedFile: string; packFile: string };

function readManifest(): { packs: ManifestEntry[] } {
  return JSON.parse(readFileSync(join(BUNDLE_DIR, "manifest.json"), "utf8")) as {
    packs: ManifestEntry[];
  };
}

describe("bundled packs", () => {
  it("manifest lists exactly the Cold Salvage demo world", () => {
    const { packs } = readManifest();
    expect(packs.map((p) => p.id)).toEqual(["world:bundled-cold-salvage"]);
    expect(packs[0]).toMatchObject({
      slug: "cold-salvage",
      seedFile: "seeds/cold-salvage.seed.md",
      packFile: "packs/cold-salvage.world.json",
    });
  });

  it("packs/ and seeds/ hold only the manifest's files", () => {
    const { packs } = readManifest();
    expect(readdirSync(join(BUNDLE_DIR, "packs")).sort()).toEqual(
      packs.map((p) => p.packFile.replace(/^packs\//, "")).sort()
    );
    expect(readdirSync(join(BUNDLE_DIR, "seeds")).sort()).toEqual(
      packs.map((p) => p.seedFile.replace(/^seeds\//, "")).sort()
    );
    for (const p of packs) {
      expect(existsSync(join(BUNDLE_DIR, p.packFile))).toBe(true);
      expect(existsSync(join(BUNDLE_DIR, p.seedFile))).toBe(true);
    }
  });

  it("each pack's meta.id matches its manifest id", () => {
    for (const p of readManifest().packs) {
      const pack = JSON.parse(readFileSync(join(BUNDLE_DIR, p.packFile), "utf8")) as {
        meta: { id: string };
      };
      expect(pack.meta.id).toBe(p.id);
    }
  });
});
