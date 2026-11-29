// @vitest-environment jsdom
/**
 * RollStrip — the one-line roll result docked above the action bar
 * (KJ playtest 2026-11-28). Fixed height, never wraps, and hands screen
 * readers the summary the line has no room to show.
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { OUTCOME_TIERS } from "@mythxengine/glyphkit";
import type { FrameResolution } from "@mythxengine/types";
import { RollStrip, resistCostLabel } from "../RollStrip";

const base: FrameResolution = {
  tier: "partial",
  summary: "Marlowe slips the lock, but the hinge shrieks",
  testLabel: "WIT · DC 14",
  roll: { natural: 12, total: 13, margin: -1 },
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: false,
};

afterEach(cleanup);

/** Text sizes below the --typo-label floor (#998), e.g. text-[7px]. */
const SUB_FLOOR = /\btext-\[(?:[0-9]|10)px\]/;

describe("RollStrip", () => {
  it.each(Object.keys(OUTCOME_TIERS) as FrameResolution["tier"][])(
    "%s shows its short label",
    (tier) => {
      render(<RollStrip resolution={{ ...base, tier }} />);
      expect(screen.getByText(OUTCOME_TIERS[tier].shortLabel)).toBeInTheDocument();
    }
  );

  it("renders the d20 face with the natural roll", () => {
    render(<RollStrip resolution={base} />);
    expect(screen.getByRole("img", { hidden: true, name: "d20 rolled 12" })).toBeInTheDocument();
  });

  it("gives the die the crit tone on crits and neutral otherwise", () => {
    const { rerender } = render(<RollStrip resolution={{ ...base, tier: "critical_failure" }} />);
    expect(screen.getByRole("img", { hidden: true })).toHaveAttribute(
      "data-tone",
      "critical-failure"
    );
    rerender(<RollStrip resolution={{ ...base, tier: "success" }} />);
    expect(screen.getByRole("img", { hidden: true })).toHaveAttribute("data-tone", "neutral");
  });

  it("truncates the test label instead of wrapping", () => {
    render(
      <RollStrip resolution={{ ...base, testLabel: "Rusted Grappling Hook vs Gate Warden" }} />
    );
    const label = screen.getByTestId("roll-strip-test");
    expect(label).toHaveTextContent("Rusted Grappling Hook vs Gate Warden");
    expect(label).toHaveClass("truncate", "min-w-0");
  });

  it("shows position and effect when the resolution has them", () => {
    render(<RollStrip resolution={{ ...base, position: "desperate", effect: "great" }} />);
    expect(screen.getByText("desperate")).toBeInTheDocument();
    expect(screen.getByText("great")).toBeInTheDocument();
  });

  it("shows no position/effect in worlds without them", () => {
    render(<RollStrip resolution={base} />);
    for (const word of ["controlled", "risky", "desperate", "limited", "standard", "great"]) {
      expect(screen.queryByText(word)).not.toBeInTheDocument();
    }
  });

  it("shows the resist cost only when one is given", () => {
    const { rerender } = render(<RollStrip resolution={base} />);
    expect(screen.queryByTestId("roll-strip-resist")).not.toBeInTheDocument();
    rerender(<RollStrip resolution={base} resistCost={{ min: 1, max: 3 }} />);
    expect(screen.getByTestId("roll-strip-resist")).toHaveTextContent("RESIST · 1–3 stress");
    rerender(<RollStrip resolution={base} resistCost={{ min: 2, max: 2 }} />);
    expect(screen.getByTestId("roll-strip-resist")).toHaveTextContent("RESIST · 2 stress");
  });

  it("is a fixed h-8 single line", () => {
    render(<RollStrip resolution={{ ...base, position: "risky", effect: "standard" }} />);
    const root = screen.getByRole("status");
    expect(root).toHaveClass("h-8", "whitespace-nowrap", "overflow-hidden");
    expect(root.className).not.toMatch(/\bflex-wrap\b/);
    for (const el of root.querySelectorAll("*")) {
      expect(el.getAttribute("class") ?? "").not.toMatch(/\bflex-wrap\b/);
    }
  });

  it("keeps readable text at or above the --typo-label floor", () => {
    render(<RollStrip resolution={{ ...base, position: "risky", effect: "standard" }} />);
    const root = screen.getByRole("status");
    expect(root).toHaveClass("text-[length:var(--typo-label)]");
    for (const el of [root, ...root.querySelectorAll("*")]) {
      expect(el.getAttribute("class") ?? "").not.toMatch(SUB_FLOOR);
    }
  });

  it("speaks '<TIER>. <summary>' from its status region", () => {
    render(<RollStrip resolution={base} />);
    const status = screen.getByRole("status");
    const spoken = "PARTIAL. Marlowe slips the lock, but the hinge shrieks";
    expect(status).toHaveAccessibleName(spoken);
    expect(status.querySelector(".sr-only")).toHaveTextContent(spoken);
  });
});

describe("resistCostLabel", () => {
  it("formats a range, a flat cost, and the unknown case", () => {
    expect(resistCostLabel({ min: 1, max: 3 })).toBe("1–3 stress");
    expect(resistCostLabel({ min: 2, max: 2 })).toBe("2 stress");
    expect(resistCostLabel(undefined)).toBe("stress");
  });
});
