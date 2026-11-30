// @vitest-environment jsdom
/**
 * PartyPanel — trauma scar pips are keyboard-reachable and named (#580),
 * and the panel's text sits on the --typo-label floor (#998).
 */
import React from "react";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot } from "@mythxengine/types";
import { PartyPanel } from "../PartyPanel";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const rook: CharacterSnapshot = {
  id: "rook",
  name: "Jack Rourke",
  hp: 5,
  maxHp: 7,
  conditions: ["Bleeding"],
  isPlayer: true,
  portraitUrl: null,
  stress: { current: 4, max: 9 },
  trauma: [
    { id: "t1", name: "Haunted", description: "Sees the drowned", acquiredAt: "" },
    { id: "t2", name: "Cold", description: "", acquiredAt: "" },
  ],
};

describe("PartyPanel trauma pips", () => {
  it("makes each pip focusable with the trauma name (and description) as its accessible name", () => {
    render(<PartyPanel party={[rook]} />);
    const haunted = screen.getByRole("img", { name: /Haunted/ });
    expect(haunted).toHaveAttribute("tabindex", "0");
    expect(haunted).toHaveAccessibleName("Trauma: Haunted — Sees the drowned");
    const cold = screen.getByRole("img", { name: /Cold/ });
    expect(cold).toHaveAccessibleName("Trauma: Cold");
    expect(haunted).not.toHaveAttribute("title");
    expect(cold).not.toHaveAttribute("title");

    haunted.focus();
    expect(haunted).toHaveFocus();
  });

  it("shows the scar name in a tooltip on focus", () => {
    vi.useFakeTimers();
    render(<PartyPanel party={[rook]} />);
    const haunted = screen.getByRole("img", { name: /Haunted/ });
    fireEvent.focus(haunted);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Haunted — Sees the drowned");
    fireEvent.blur(haunted);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("renders no pips for a character without trauma", () => {
    render(<PartyPanel party={[{ ...rook, trauma: [] }]} />);
    expect(screen.queryByRole("img", { name: /Trauma/ })).toBeNull();
  });
});

describe("PartyPanel type floor", () => {
  it("uses no arbitrary px text size below --typo-label on readable text", () => {
    const { container } = render(<PartyPanel party={[rook]} />);
    // aria-hidden glyphs (the initials avatar) may sit below the floor (#998).
    const subFloor = Array.from(container.querySelectorAll<HTMLElement>("[class]")).filter(
      (el) => /text-\[(7|8|9|10)px\]/.test(el.className) && !el.closest('[aria-hidden="true"]')
    );
    expect(subFloor).toEqual([]);
  });
});
