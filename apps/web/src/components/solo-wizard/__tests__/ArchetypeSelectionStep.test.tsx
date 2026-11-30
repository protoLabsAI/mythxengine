/**
 * Tests for ArchetypeCard ability rendering (#1245).
 *
 * World abilities are raw scores in the world's own scale (a d100 world's
 * STR 48 is a score, not a +48 bonus), so the card shows the plain value
 * in a neutral colour.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypeCard } from "../ArchetypeSelectionStep";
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
