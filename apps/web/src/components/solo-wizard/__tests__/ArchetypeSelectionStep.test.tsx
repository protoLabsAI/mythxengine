/**
 * Tests for ArchetypeCard ability rendering (#1245).
 *
 * World abilities are raw scores in the world's own scale (a d100 world's
 * STR 48 is a score, not a +48 bonus), so the card shows the plain value
 * in a neutral colour.
 *
 * @vitest-environment jsdom
 */

import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypeCard, ArchetypeSelectionStep } from "../ArchetypeSelectionStep";
import type { ArchetypeData } from "../types";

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const hauler: ArchetypeData = {
  id: "hauler",
  name: "Hauler",
  tagline: "Moves what others can't",
  description: "A salvage hauler.",
  playstyle: "tank",
  starting: {
    abilities: { STR: 48, SPD: 30, SAN: -2 },
    hp: 12,
    maxHp: 12,
  },
  startingItems: [],
  features: [],
};

describe("ArchetypeCard abilities", () => {
  it("renders raw world scores without a + sign or outcome tint", () => {
    render(<ArchetypeCard archetype={hauler} selected={false} onClick={() => {}} />);

    const score = screen.getByText("48");
    expect(score).toBeInTheDocument();
    expect(screen.queryByText("+48")).not.toBeInTheDocument();
    expect(score).toHaveClass("text-(--foreground)");
    expect(score).not.toHaveClass("text-(--success)");

    const negative = screen.getByText("-2");
    expect(negative).toHaveClass("text-(--foreground)");
    expect(negative).not.toHaveClass("text-(--destructive)");
  });
});

describe("ArchetypeSelectionStep renders the world's own abilities", () => {
  const sevenAbilities = { STR: 48, SPD: 31, INT: 55, CMB: 42, SAN: 60, FEAR: 27, BODY: 50 };
  const investigator = {
    id: "investigator",
    name: "Investigator",
    tagline: "Asks the wrong questions",
    description: "A d100 occult investigator.",
    playstyle: "investigation",
    starting: { abilities: sevenAbilities, hp: 10, maxHp: 10 },
    startingItems: [],
    features: [],
  };

  it("shows all seven abilities as plain scores in route order, no default four", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ archetypes: [investigator] }) })
    );
    render(<ArchetypeSelectionStep worldId="w1" selectedArchetypeId={null} onSelect={() => {}} />);

    const button = await screen.findByRole("button", { name: /Investigator/ });
    const card = within(button);

    const labels: string[] = [];
    for (const [ability, value] of Object.entries(sevenAbilities)) {
      const label = card.getByText(ability);
      labels.push(label.textContent ?? "");
      const chip = label.parentElement;
      expect(chip).not.toBeNull();
      expect(within(chip as HTMLElement).getByText(String(value))).toBeInTheDocument();
    }
    // Rendered in the order the route returned them.
    const rendered = Array.from(button.querySelectorAll("span > span:first-child"))
      .map((el) => el.textContent)
      .filter((t): t is string => !!t && t in sevenAbilities);
    expect(rendered).toEqual(Object.keys(sevenAbilities));

    expect(card.getByText("48")).toBeInTheDocument();
    expect(card.queryByText("+48")).not.toBeInTheDocument();
    expect(button.textContent).not.toMatch(/\+\d/);
    for (const legacy of ["AGI", "WIT", "CON"]) {
      expect(card.queryByText(legacy)).not.toBeInTheDocument();
    }
  });
});
