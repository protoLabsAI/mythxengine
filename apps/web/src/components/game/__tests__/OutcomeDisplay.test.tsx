/**
 * OutcomeDisplay renders position and effect through GlyphKit's tinted
 * StakesChips (#998) — labeled badges on a tint of the status token — and
 * hides them when either is missing or showPositionEffect is off.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { OutcomeDisplay, type TestOutcome } from "../OutcomeDisplay";

const base: TestOutcome = {
  outcome: "partial",
  position: "desperate",
  effectLevel: "great",
  skill: "Stealth",
  characterName: "Rook",
};

describe("OutcomeDisplay position/effect", () => {
  it("renders position and effect as tinted StakesChips badges", () => {
    const { container } = render(<OutcomeDisplay outcome={base} />);

    const position = container.querySelector<HTMLElement>("[data-stakes-position]");
    const effect = container.querySelector<HTMLElement>("[data-stakes-effect]");
    expect(position).toHaveAttribute("data-stakes-position", "desperate");
    expect(position).toHaveTextContent("Desperate");
    expect(position?.className).toContain("var(--error)_20%");
    expect(effect).toHaveAttribute("data-stakes-effect", "great");
    expect(effect).toHaveTextContent("Great");
    expect(effect?.className).toContain("var(--success)_20%");
    // No test line: the skill already shows in the header.
    expect(screen.getAllByText(/Stealth/)).toHaveLength(1);
  });

  it("renders the badges in the expanded variant", () => {
    const { container } = render(
      <OutcomeDisplay
        variant="expanded"
        outcome={{ ...base, position: "controlled", effectLevel: "limited" }}
      />
    );
    expect(container.querySelector("[data-stakes-position]")).toHaveTextContent("Controlled");
    expect(container.querySelector("[data-stakes-effect]")).toHaveTextContent("Limited");
  });

  it("omits the badges when showPositionEffect is false", () => {
    const { container } = render(<OutcomeDisplay outcome={base} showPositionEffect={false} />);
    expect(container.querySelector("[data-stakes-position]")).toBeNull();
    expect(container.querySelector("[data-stakes-effect]")).toBeNull();
  });

  it("omits the badges when effect is missing", () => {
    const { container } = render(<OutcomeDisplay outcome={{ ...base, effectLevel: undefined }} />);
    expect(container.querySelector("[data-stakes-position]")).toBeNull();
  });
});
