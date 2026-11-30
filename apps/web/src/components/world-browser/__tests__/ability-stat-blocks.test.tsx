/**
 * World-browser stat blocks render the world's own ability set (#1245
 * follow-up). A world like cold-salvage defines STR/SPD/INT/CMB/SAN/FEAR/BODY;
 * the Archetype, Monster and NPC pages must show those keys, in the entity's
 * order, not a fixed STR/AGI/WIT/CON list with fabricated zeros.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypePage } from "../pages/ArchetypePage";
import { MonsterPage } from "../pages/MonsterPage";
import { NPCPage } from "../pages/NPCPage";
import { abilityStatEntries } from "../pages/ability-entries";

beforeEach(() => {
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
});

const COLD_SALVAGE_ABILITIES = { STR: 1, SPD: 2, INT: 0, CMB: -1, SAN: 3, FEAR: -2, BODY: 1 };

/** Every stat-block row as [label, value], in DOM order. */
function statRows(container: HTMLElement): Array<[string, string]> {
  return Array.from(container.querySelectorAll("dt")).map((dt) => [
    dt.textContent ?? "",
    dt.nextElementSibling?.textContent ?? "",
  ]);
}

describe("abilityStatEntries", () => {
  it("emits one entry per present key, in object order", () => {
    expect(abilityStatEntries(COLD_SALVAGE_ABILITIES, String).map((e) => e.label)).toEqual([
      "STR",
      "SPD",
      "INT",
      "CMB",
      "SAN",
      "FEAR",
      "BODY",
    ]);
  });

  it("returns nothing for absent abilities and skips non-numeric values", () => {
    expect(abilityStatEntries(undefined, String)).toEqual([]);
    const junk = { STR: 1, SPD: "fast" } as unknown as Record<string, number>;
    expect(abilityStatEntries(junk, String)).toEqual([{ label: "STR", value: "1" }]);
  });
});

describe("ArchetypePage", () => {
  it("renders the world's own abilities with +/- formatting", () => {
    const { container } = render(
      <ArchetypePage
        entity={{
          id: "salvager",
          name: "Salvager",
          starting: { hp: 8, maxHp: 10, abilities: COLD_SALVAGE_ABILITIES },
        }}
      />
    );
    expect(statRows(container)).toEqual([
      ["HP", "8 / 10"],
      ["STR", "+1"],
      ["SPD", "+2"],
      ["INT", "0"],
      ["CMB", "-1"],
      ["SAN", "+3"],
      ["FEAR", "-2"],
      ["BODY", "+1"],
    ]);
    expect(container.textContent).not.toMatch(/AGI|WIT|CON/);
  });
});

describe("MonsterPage", () => {
  it("renders the world's own abilities after HP and Armor", () => {
    const { container } = render(
      <MonsterPage
        entity={{
          id: "hull-crawler",
          name: "Hull Crawler",
          hp: 12,
          armor: 2,
          abilities: { STR: 2, SPD: 0, SAN: -3 },
        }}
      />
    );
    expect(statRows(container).slice(0, 5)).toEqual([
      ["HP", "12"],
      ["Armor", "2"],
      ["STR", "+2"],
      ["SPD", "+0"],
      ["SAN", "-3"],
    ]);
    expect(container.textContent).not.toMatch(/AGI|WIT/);
  });

  it("fabricates no ability rows when abilities are omitted", () => {
    const { container } = render(<MonsterPage entity={{ id: "minion", name: "Minion", hp: 3 }} />);
    expect(statRows(container).map(([label]) => label)).toEqual(["HP", "Armor"]);
  });
});

describe("NPCPage", () => {
  it("renders combat-stat abilities from the NPC's own keys", () => {
    const { container } = render(
      <NPCPage
        entity={{
          id: "dock-boss",
          name: "Dock Boss",
          combatStats: { hp: 9, abilities: { CMB: 2, FEAR: 1 } },
        }}
      />
    );
    expect(statRows(container)).toEqual(
      expect.arrayContaining([
        ["HP", "9"],
        ["CMB", "2"],
        ["FEAR", "1"],
      ])
    );
    expect(container.textContent).not.toMatch(/AGI|WIT/);
  });
});
