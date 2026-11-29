// @vitest-environment jsdom
/**
 * StakesChips type floor (#998, #577): the stakes are text the player
 * decides a roll on, so the `inline`, `chips` and `tinted` variants render at
 * `--typo-label` (11px) — never the old 7px / 8px.
 */

import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { StakesChips, type StakesDisplay } from "../components/StakesChips.js";

afterEach(cleanup);

const LABEL = "text-[length:var(--typo-label)]";
const SUB_FLOOR = /text-\[(?:[0-9]|10)px\]/;

const stakes: StakesDisplay = {
  position: "risky",
  effect: "standard",
  ability: "WIT",
  difficulty: "hard",
};

describe("StakesChips type floor", () => {
  it("inline variant sizes its text at --typo-label", () => {
    const { getByTestId } = render(
      <StakesChips data-testid="stakes" stakes={stakes} className="ml-1" />
    );
    const root = getByTestId("stakes");
    expect(root.className).toContain(LABEL);
    expect(root.className).toContain("ml-1");
    expect(root.outerHTML).not.toMatch(SUB_FLOOR);
    expect(Array.from(root.children).map((c) => c.textContent)).toEqual([
      "risky",
      "standard",
      "WIT · hard",
    ]);
  });

  it("chips variant sizes every chip at --typo-label", () => {
    const { getByTestId } = render(
      <StakesChips data-testid="stakes" variant="chips" stakes={stakes} />
    );
    const root = getByTestId("stakes");
    const chips = Array.from(root.querySelectorAll("span.border-pixel"));
    expect(chips.map((c) => c.textContent)).toEqual(["WIT · hard", "risky", "standard"]);
    for (const chip of chips) {
      expect(chip.className).toContain(LABEL);
      // the size class survives cn()'s merge with the chip's color class
      expect(chip.className).toMatch(/text-\[var\(--/);
    }
    expect(root.outerHTML).not.toMatch(SUB_FLOOR);
  });

  it("tinted variant sizes every badge at --typo-label", () => {
    const { getByTestId } = render(
      <StakesChips data-testid="stakes" variant="tinted" stakes={stakes} />
    );
    const root = getByTestId("stakes");
    const badges = Array.from(root.children);
    expect(badges.map((b) => b.textContent)).toEqual(["Risky", "Standard", "WIT · hard"]);
    for (const badge of badges) {
      expect(badge.className).toContain(LABEL);
    }
    expect(root.outerHTML).not.toMatch(SUB_FLOOR);
  });
});
