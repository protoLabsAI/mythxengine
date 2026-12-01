/**
 * Every GM eval case plays the one bundled demo world, Cold Salvage, and
 * every pack id a case names must exist in that pack — an eval against a
 * missing world, archetype, location or clock fails before any model runs.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GM_EVAL_CASES, type GmEvalCase, type JsonValue } from "../cases";

const PACK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../packages/mcp-server/bundled-packs/packs/cold-salvage.world.json"
);

interface PackEntity {
  id: string;
}

interface ColdSalvagePack {
  meta: { id: string };
  [section: string]: unknown;
}

function loadPack(): ColdSalvagePack {
  return JSON.parse(readFileSync(PACK_PATH, "utf8")) as ColdSalvagePack;
}

function entitiesOf(section: unknown): PackEntity[] {
  if (section === null || typeof section !== "object") return [];
  const values = Array.isArray(section) ? section : Object.values(section);
  return values.filter(
    (v): v is PackEntity =>
      v !== null && typeof v === "object" && typeof (v as PackEntity).id === "string"
  );
}

/** Every id the pack defines: its own, each entity's, and each situation clock's. */
function packIds(pack: ColdSalvagePack): Set<string> {
  const ids = new Set<string>([pack.meta.id]);
  for (const [key, section] of Object.entries(pack)) {
    if (key === "meta") continue;
    for (const entity of entitiesOf(section)) {
      ids.add(entity.id);
      const clocks = (entity as { clocks?: unknown }).clocks;
      const clockList = Array.isArray(clocks) ? clocks : clocks ? [clocks] : [];
      for (const clock of entitiesOf(clockList)) ids.add(clock.id);
    }
  }
  return ids;
}

const PACK_ID =
  /^(world|archetype|location|npc|monster|item|encounter|condition|situation|arc|faction|clock):/;

function stringsIn(value: JsonValue): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(stringsIn);
  return [];
}

/** The pack ids a case names: its world, archetype, and any id it expects in state or clocks. */
function referencedIds(evalCase: GmEvalCase): string[] {
  const ids = [evalCase.setup.world];
  if (evalCase.setup.archetype !== undefined) ids.push(evalCase.setup.archetype);
  for (const check of evalCase.checks) {
    if (check.kind === "stateEquals")
      ids.push(...stringsIn(check.value).filter((s) => PACK_ID.test(s)));
    if (check.kind === "clockTicked" && check.clockId !== undefined) ids.push(check.clockId);
  }
  return ids;
}

describe("GM eval cases against the bundled Cold Salvage pack", () => {
  const pack = loadPack();
  const ids = packIds(pack);

  it("plays every case in world:bundled-cold-salvage", () => {
    expect(pack.meta.id).toBe("world:bundled-cold-salvage");
    for (const c of GM_EVAL_CASES) expect(c.setup.world, c.id).toBe(pack.meta.id);
  });

  it("names only ids that exist in cold-salvage.world.json", () => {
    const unknown = GM_EVAL_CASES.flatMap((c) =>
      referencedIds(c)
        .filter((id) => !ids.has(id))
        .map((id) => `${c.id}: ${id}`)
    );
    expect(unknown).toEqual([]);
  });

  it("checks archetype and location ids, not just the world", () => {
    const named = GM_EVAL_CASES.flatMap(referencedIds);
    expect(named.some((id) => id.startsWith("archetype:"))).toBe(true);
    expect(named.some((id) => id.startsWith("location:"))).toBe(true);
  });

  it("flags an id the pack doesn't define", () => {
    expect(ids.has("location:not-in-the-pack")).toBe(false);
    expect(ids.has("location:hab-ring")).toBe(true);
    expect(ids.has("archetype:wrench")).toBe(true);
  });
});
