/**
 * The rulebook and world-browser tables render through GlyphKit `Table`
 * (#998): header cells carry `scope`, number columns carry `numeric`, the
 * first cell heads its row where it names the row, and no header falls
 * below the --typo-label floor (the old markup used `text-[8px]`).
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect } from "vitest";
import { render, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ContentBlockView } from "../../rulebook/ContentBlocks";
import { EncounterPage } from "../pages/EncounterPage";
import { LocationPage } from "../pages/LocationPage";
import { MonsterPage } from "../pages/MonsterPage";

function onlyTable(container: HTMLElement): HTMLTableElement {
  const tables = container.querySelectorAll("table");
  expect(tables).toHaveLength(1);
  return tables[0] as HTMLTableElement;
}

function headerTexts(table: HTMLTableElement): string[] {
  return Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent ?? "");
}

function expectNoSubFloorText(table: HTMLTableElement) {
  expect(table.innerHTML).not.toContain("text-[8px]");
}

describe("rulebook ContentBlockView table", () => {
  it("renders headers and rows in order through GlyphKit Table", () => {
    const { container } = render(
      <ContentBlockView
        entryHrefs={new Map()}
        block={{
          kind: "table",
          caption: "The ladder",
          headers: ["Outcome", "Margin", "Meaning"],
          rows: [
            ["success", "0 to 9", "Full intended effect"],
            ["partial", "-4 to -1", "Yes, but"],
          ],
        }}
      />
    );
    const table = onlyTable(container);
    expect(table).toHaveAttribute("data-density", "default");
    expect(headerTexts(table)).toEqual(["Outcome", "Margin", "Meaning"]);
    for (const th of Array.from(table.querySelectorAll("thead th"))) {
      expect(th).toHaveAttribute("scope", "col");
    }

    const rows = table.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(Array.from(rows[0].querySelectorAll("td")).map((td) => td.textContent)).toEqual([
      "success",
      "0 to 9",
      "Full intended effect",
    ]);
    expect(within(container).getByText("The ladder")).toBeInTheDocument();
    expectNoSubFloorText(table);
  });
});

describe("EncounterPage monsters table", () => {
  it("heads each row with the monster and marks Count numeric", () => {
    const { container } = render(
      <EncounterPage
        entity={{
          id: "ambush",
          name: "Ambush",
          type: "combat",
          combat: {
            monsters: [{ monsterId: "ghoul", count: 3 }, { monsterId: "wight" }],
          },
        }}
      />
    );
    const table = onlyTable(container);
    expect(headerTexts(table)).toEqual(["Monster", "Count"]);
    const [, countHeader] = Array.from(table.querySelectorAll("thead th"));
    expect(countHeader).toHaveAttribute("data-numeric", "true");

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(2);
    const rowHead = rows[0].querySelector("th");
    expect(rowHead).toHaveAttribute("scope", "row");
    expect(rowHead).toHaveTextContent("ghoul");
    const count = rows[0].querySelector("td");
    expect(count).toHaveAttribute("data-numeric", "true");
    expect(count).toHaveTextContent("3");
    // Missing count still defaults to 1.
    expect(rows[1].querySelector("td")).toHaveTextContent("1");
    expectNoSubFloorText(table);
  });
});

describe("LocationPage encounter table", () => {
  it("numbers each encounter in a numeric die column", () => {
    const { container } = render(
      <LocationPage
        entity={{
          id: "crypt",
          name: "Crypt",
          encounters: ["rats", "ghost"],
        }}
      />
    );
    const table = onlyTable(container);
    expect(headerTexts(table)).toEqual(["d2", "Encounter"]);
    expect(table.querySelector("thead th")).toHaveAttribute("data-numeric", "true");

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows.map((r) => Array.from(r.querySelectorAll("td")).map((c) => c.textContent))).toEqual(
      [
        ["1", "rats"],
        ["2", "ghost"],
      ]
    );
    expect(rows[0].querySelector("td")).toHaveAttribute("data-numeric", "true");
    expectNoSubFloorText(table);
  });
});

describe("MonsterPage attacks table", () => {
  it("heads each row with the attack name and keeps flavor as a spanning row", () => {
    const { container } = render(
      <MonsterPage
        entity={{
          id: "ghoul",
          name: "Ghoul",
          attacks: [
            {
              name: "Claw",
              ability: "STR",
              damage: "1d6",
              properties: ["paralyzing", "melee"],
              flavor: "Filthy nails rake flesh.",
            },
            { name: "Bite" },
          ],
        }}
      />
    );
    const table = onlyTable(container);
    expect(headerTexts(table)).toEqual(["Name", "Ability", "Damage", "Properties"]);

    const rows = Array.from(table.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(3);

    const claw = rows[0];
    expect(claw.querySelector("th")).toHaveAttribute("scope", "row");
    expect(claw.querySelector("th")).toHaveTextContent("Claw");
    expect(Array.from(claw.querySelectorAll("td")).map((c) => c.textContent)).toEqual([
      "STR",
      "1d6",
      "paralyzing, melee",
    ]);
    // The flavor row sits under its attack, so the attack row drops its divider.
    expect(claw.classList).toContain("border-b-0");
    expect(claw.className).not.toContain("border-b-[length:");

    const flavor = rows[1].querySelector("td");
    expect(flavor).toHaveAttribute("colspan", "4");
    expect(flavor).toHaveTextContent("Filthy nails rake flesh.");

    const bite = rows[2];
    expect(bite.querySelector("th")).toHaveTextContent("Bite");
    expect(Array.from(bite.querySelectorAll("td")).map((c) => c.textContent)).toEqual([
      "—",
      "—",
      "—",
    ]);
    expect(bite.classList).not.toContain("border-b-0");
    expectNoSubFloorText(table);
  });
});
