// @vitest-environment jsdom
/**
 * StakesChips `tinted` variant (#998): labeled position/effect badges on a
 * 20% color-mix tint of the status token, bordered and texted in the token.
 * The `inline` and `chips` variants are covered in stakes-chips.test.tsx.
 */

import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  StakesChips,
  STAKES_POSITIONS,
  STAKES_EFFECTS,
  type StakesPosition,
  type StakesEffect,
} from "../components/StakesChips.js";

afterEach(cleanup);

const POSITION_TOKEN: Record<StakesPosition, string> = {
  controlled: "--success",
  risky: "--warning",
  desperate: "--error",
};
const POSITION_LABEL: Record<StakesPosition, string> = {
  controlled: "Controlled",
  risky: "Risky",
  desperate: "Desperate",
};
const EFFECT_TOKEN: Record<StakesEffect, string> = {
  limited: "--foreground-muted",
  standard: "--info",
  great: "--success",
};
const EFFECT_LABEL: Record<StakesEffect, string> = {
  limited: "Limited",
  standard: "Standard",
  great: "Great",
};

function expectTinted(el: Element, token: string) {
  const cls = el.className;
  expect(cls).toContain(`bg-[color-mix(in_srgb,var(${token})_20%,transparent)]`);
  expect(cls).toContain(`border-[var(${token})]`);
  expect(cls).toContain(`text-[var(${token})]`);
  expect(cls).toContain("text-[length:var(--typo-label)]");
  // tokens only — no hex, no Tailwind palette colours
  expect(cls).not.toMatch(/#[0-9a-f]{3,8}/i);
  expect(cls).not.toMatch(/\b(?:bg|text|border)-(?:red|green|blue|yellow|amber|gray|slate)-\d/);
}

describe("StakesChips variant=tinted", () => {
  it.each(STAKES_POSITIONS)("renders a labeled, tinted %s position badge", (position) => {
    const { container } = render(
      <StakesChips variant="tinted" stakes={{ position }} showTest={false} />
    );
    const badge = container.querySelector(`[data-stakes-position="${position}"]`);
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe(POSITION_LABEL[position]);
    expectTinted(badge!, POSITION_TOKEN[position]);
  });

  it.each(STAKES_EFFECTS)("renders a labeled, tinted %s effect badge", (effect) => {
    const { container } = render(<StakesChips variant="tinted" stakes={{ effect }} />);
    const badge = container.querySelector(`[data-stakes-effect="${effect}"]`);
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe(EFFECT_LABEL[effect]);
    expectTinted(badge!, EFFECT_TOKEN[effect]);
  });

  it("renders position, effect and the test line together, and forwards props", () => {
    const { getByTestId } = render(
      <StakesChips
        variant="tinted"
        className="ml-1"
        data-testid="stakes"
        stakes={{ position: "risky", effect: "standard", ability: "WIT", difficulty: "hard" }}
      />
    );
    const root = getByTestId("stakes");
    expect(root.className).toContain("ml-1");
    expect(Array.from(root.children).map((c) => c.textContent)).toEqual([
      "Risky",
      "Standard",
      "WIT · hard",
    ]);
  });

  it("omits badges for absent position/effect", () => {
    const { container } = render(<StakesChips variant="tinted" stakes={{}} />);
    expect(container.firstElementChild!.children.length).toBe(0);
  });
});

describe("StakesChips default variant (unchanged)", () => {
  it("renders lowercase coloured text spans, no tinted badges", () => {
    const { getByTestId } = render(
      <StakesChips
        data-testid="stakes"
        stakes={{ position: "desperate", effect: "limited", skill: "stealth" }}
      />
    );
    const root = getByTestId("stakes");
    expect(root.className).toContain("text-[length:var(--typo-label)]");
    const spans = Array.from(root.children);
    expect(spans.map((s) => s.textContent)).toEqual(["desperate", "limited", "stealth"]);
    expect(spans[0]!.className).toBe("text-[var(--error)]");
    expect(spans[1]!.className).toBe("text-[var(--foreground-muted)]");
    expect(spans[2]!.className).toBe("text-[var(--info)]");
    expect(root.innerHTML).not.toContain("color-mix");
  });

  it("chips variant still renders bordered pixel chips", () => {
    const { getByTestId } = render(
      <StakesChips data-testid="stakes" variant="chips" stakes={{ position: "risky" }} />
    );
    const chip = getByTestId("stakes").querySelector("span.border-pixel");
    expect(chip?.textContent).toBe("risky");
    expect(chip?.className).not.toContain("color-mix");
  });
});
