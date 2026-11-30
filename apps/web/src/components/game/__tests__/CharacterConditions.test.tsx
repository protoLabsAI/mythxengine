/**
 * The character surfaces (CharacterBar panels, CharacterDetailPanel,
 * AIPartyMemberCard) render conditions with GlyphKit's ConditionBadge /
 * ConditionList (#998): polarity-coloured badges, and icon-size badges
 * carry an accessible name instead of relying on a hover title.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { CharacterSnapshot } from "@mythxengine/types";
import { PlayerCharacterPanel, PartyMemberPanel } from "../CharacterBar";
import { CharacterDetailPanel } from "../CharacterDetailPanel";
import { AIPartyMemberCard } from "../AIPartyMemberCard";

function snapshot(conditions: string[]): CharacterSnapshot {
  return {
    id: "rook",
    name: "Rook",
    hp: 5,
    maxHp: 7,
    conditions,
    isPlayer: true,
    portraitUrl: null,
  };
}

function badges(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>("[data-condition]"));
}

describe("PlayerCharacterPanel conditions", () => {
  it("renders up to three icon badges with accessible names and polarity", () => {
    const { container } = render(
      <PlayerCharacterPanel character={snapshot(["poisoned", "blessed", "hidden", "prone"])} />
    );

    const shown = badges(container);
    expect(shown.map((b) => b.dataset.condition)).toEqual(["poisoned", "blessed", "hidden"]);
    expect(shown.map((b) => b.dataset.polarity)).toEqual(["negative", "positive", "neutral"]);
    expect(shown.every((b) => b.dataset.size === "icon")).toBe(true);
    expect(screen.getByRole("img", { name: "Poisoned" })).toBeInTheDocument();
    expect(screen.getByText("+1")).toBeInTheDocument();
  });
});

describe("PartyMemberPanel conditions", () => {
  it("renders up to two icon badges", () => {
    const { container } = render(
      <PartyMemberPanel character={snapshot(["stunned", "hasted", "bleeding"])} />
    );

    const shown = badges(container);
    expect(shown.map((b) => b.dataset.condition)).toEqual(["stunned", "hasted"]);
    expect(shown.every((b) => b.dataset.size === "icon")).toBe(true);
    expect(screen.getByRole("img", { name: "Hasted" })).toBeInTheDocument();
  });
});

describe("CharacterDetailPanel conditions", () => {
  it("renders labelled default-size badges", () => {
    const { container } = render(
      <CharacterDetailPanel character={snapshot(["poisoned", "blessed"])} />
    );

    const shown = badges(container);
    expect(shown.map((b) => b.dataset.size)).toEqual(["default", "default"]);
    expect(screen.getByText("Poisoned")).toBeInTheDocument();
    expect(screen.getByText("Blessed")).toBeInTheDocument();
  });

  it("renders no condition list when there are none", () => {
    const { container } = render(<CharacterDetailPanel character={snapshot([])} />);
    expect(badges(container)).toHaveLength(0);
    expect(screen.queryByText("Conditions")).toBeNull();
  });
});

describe("AIPartyMemberCard conditions", () => {
  it("renders every condition as an icon badge", () => {
    const { container } = render(
      <AIPartyMemberCard character={{ ...snapshot(["frightened", "shielded"]), isPlayer: false }} />
    );

    const shown = badges(container);
    expect(shown.map((b) => b.dataset.polarity)).toEqual(["negative", "positive"]);
    expect(shown.every((b) => b.dataset.size === "icon")).toBe(true);
    expect(screen.getByRole("img", { name: "Frightened" })).toBeInTheDocument();
  });
});
