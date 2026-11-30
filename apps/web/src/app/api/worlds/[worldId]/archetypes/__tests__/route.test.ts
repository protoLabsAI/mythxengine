/**
 * GET /api/worlds/:worldId/archetypes returns each archetype's abilities
 * from its world's rules (#1245) — cold-salvage's STR/SPD/INT/CMB/SAN/
 * FEAR/BODY, not the default STR/AGI/WIT/CON.
 *
 * The compiled pack is the real bundled cold-salvage file, served by a
 * stubbed `getWorldCompiled`; the media manifest is empty.
 */

import { readFileSync } from "fs";
import { resolve } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const coldSalvage = readFileSync(
  resolve(process.cwd(), "../../packages/mcp-server/bundled-packs/packs/cold-salvage.world.json"),
  "utf8"
);

const getWorldCompiled = vi.fn<(db: unknown, worldId: string) => string | null>();

vi.mock("@mythxengine/storage", () => ({
  getDb: vi.fn(() => ({})),
  getWorldCompiled: (db: unknown, worldId: string) => getWorldCompiled(db, worldId),
  WorldMediaManager: class {
    async list() {
      return [];
    }
  },
}));

import { GET } from "../route";
import { ArchetypesResponseSchema } from "@/components/solo-wizard/archetype-schema";

async function fetchArchetypes(worldId: string) {
  return GET(new Request(`http://localhost/api/worlds/${worldId}/archetypes`), {
    params: Promise.resolve({ worldId }),
  });
}

beforeEach(() => {
  getWorldCompiled.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/worlds/:worldId/archetypes — world abilities", () => {
  it("returns cold-salvage's own ability record for every archetype", async () => {
    getWorldCompiled.mockReturnValue(coldSalvage);

    const res = await fetchArchetypes("cold-salvage");
    expect(res.status).toBe(200);
    const { archetypes } = ArchetypesResponseSchema.parse(await res.json());

    const hauler = archetypes.find((a) => a.id === "archetype:hauler");
    expect(hauler?.starting.abilities).toEqual({
      STR: 48,
      SPD: 32,
      INT: 25,
      CMB: 32,
      SAN: 25,
      FEAR: 32,
      BODY: 45,
    });

    expect(archetypes).toHaveLength(4);
    for (const archetype of archetypes) {
      expect(Object.keys(archetype.starting.abilities)).toEqual([
        "STR",
        "SPD",
        "INT",
        "CMB",
        "SAN",
        "FEAR",
        "BODY",
      ]);
    }
  });

  it("fills an ability the archetype omits with the world's defaultValue", async () => {
    const pack = JSON.parse(coldSalvage) as {
      archetypes: Record<string, { starting: { abilities: Record<string, number> } }>;
      rules: { abilities: { replace: Array<{ id: string; defaultValue: number }> } };
    };
    delete pack.archetypes["archetype:hauler"].starting.abilities.BODY;
    const bodyDefault = pack.rules.abilities.replace.find((d) => d.id === "BODY")?.defaultValue;
    getWorldCompiled.mockReturnValue(JSON.stringify(pack));

    const res = await fetchArchetypes("cold-salvage");
    const { archetypes } = ArchetypesResponseSchema.parse(await res.json());
    const hauler = archetypes.find((a) => a.id === "archetype:hauler");
    expect(hauler?.starting.abilities.BODY).toBe(bodyDefault);
    expect(hauler?.starting.abilities).not.toHaveProperty("AGI");
  });

  it("returns the default ability set for a world without ability rules", async () => {
    getWorldCompiled.mockReturnValue(
      JSON.stringify({
        archetypes: {
          rogue: { name: "Rogue", starting: { abilities: { AGI: 2, WIT: 1 }, hp: 6 } },
        },
      })
    );

    const res = await fetchArchetypes("plain");
    const { archetypes } = ArchetypesResponseSchema.parse(await res.json());
    expect(archetypes[0].starting.abilities).toEqual({ STR: 0, AGI: 2, WIT: 1, CON: 0 });
  });
});
