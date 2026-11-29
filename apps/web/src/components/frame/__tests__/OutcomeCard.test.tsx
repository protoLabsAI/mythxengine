// @vitest-environment jsdom
/**
 * OutcomeCard — the inline roll card at the bottom of the turn (KJ playtest
 * 2026-11-29): die, trait, what the roll needed and the tier — nothing
 * else. Screen readers get the summary the card does not show.
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { OUTCOME_TIERS } from "@mythxengine/glyphkit";
import type { FrameResolution } from "@mythxengine/types";
import { OutcomeCard, rollNeeded, rollTrait } from "../OutcomeCard";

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

describe("OutcomeCard", () => {
  it.each(Object.keys(OUTCOME_TIERS) as FrameResolution["tier"][])(
    "%s shows its short label",
    (tier) => {
      render(<OutcomeCard resolution={{ ...base, tier }} />);
      expect(screen.getByText(OUTCOME_TIERS[tier].shortLabel)).toBeInTheDocument();
    }
  );

  it("renders the d20 face with the natural roll", () => {
    render(<OutcomeCard resolution={base} />);
    expect(screen.getByRole("img", { hidden: true, name: "d20 rolled 12" })).toBeInTheDocument();
  });

  it("gives the die the crit tone on crits and neutral otherwise", () => {
    const { rerender } = render(<OutcomeCard resolution={{ ...base, tier: "critical_failure" }} />);
    expect(screen.getByRole("img", { hidden: true })).toHaveAttribute(
      "data-tone",
      "critical-failure"
    );
    rerender(<OutcomeCard resolution={{ ...base, tier: "success" }} />);
    expect(screen.getByRole("img", { hidden: true })).toHaveAttribute("data-tone", "neutral");
  });

  it("shows only the trait, the roll, what it needed and the tier (KJ playtest 2026-11-29)", () => {
    render(
      <OutcomeCard
        resolution={{
          ...base,
          tier: "success",
          summary: "Garrett Ash succeeded at stealth (standard, risky)",
          testLabel: "STEALTH · DC 12",
          roll: { natural: 13, total: 13, margin: 1 },
          position: "risky",
          effect: "standard",
          resistable: { severity: "2 harm" },
        }}
      />
    );
    const card = screen.getByRole("status");
    expect(screen.getByText("STEALTH")).toBeInTheDocument();
    expect(screen.getByText("13")).toBeInTheDocument();
    expect(screen.getByText("needs 12")).toBeInTheDocument();
    expect(screen.getByText("SUCCESS")).toBeInTheDocument();
    // The summary is spoken, never shown.
    const summary = "Garrett Ash succeeded at stealth (standard, risky)";
    expect(card.querySelector(".sr-only")).toHaveTextContent(summary);
    // Everything visible: no position/effect, no DC, no resist cost, no summary.
    const visible = card.querySelector(':scope > [aria-hidden="true"]') as HTMLElement;
    expect(card.children).toHaveLength(2);
    expect(visible.textContent).toBe("13STEALTHneeds 12SUCCESS");
    expect(visible.textContent).not.toMatch(/risky|standard|DC 12|RESIST|stress|succeeded/i);
  });

  it("an attack (no margin) shows its test label as is and no 'needs'", () => {
    render(
      <OutcomeCard
        resolution={{
          ...base,
          testLabel: "Iron Knife vs Enforcer",
          roll: { natural: 15, total: 18 },
        }}
      />
    );
    expect(screen.getByTestId("roll-strip-test")).toHaveTextContent("Iron Knife vs Enforcer");
    expect(screen.queryByTestId("roll-strip-needed")).not.toBeInTheDocument();
  });

  it("truncates a long trait instead of wrapping", () => {
    render(
      <OutcomeCard resolution={{ ...base, testLabel: "Rusted Grappling Hook vs Gate Warden" }} />
    );
    const label = screen.getByTestId("roll-strip-test");
    expect(label).toHaveTextContent("Rusted Grappling Hook vs Gate Warden");
    expect(label).toHaveClass("truncate", "min-w-0");
    expect(screen.getByRole("status")).toHaveClass("whitespace-nowrap");
  });

  it("keeps readable text at or above the --typo-label floor", () => {
    render(<OutcomeCard resolution={{ ...base, position: "risky", effect: "standard" }} />);
    const root = screen.getByRole("status");
    expect(root).toHaveClass("text-[length:var(--typo-label)]");
    for (const el of [root, ...root.querySelectorAll("*")]) {
      expect(el.getAttribute("class") ?? "").not.toMatch(SUB_FLOOR);
    }
  });

  it("speaks '<TIER>. <summary>' from its status region", () => {
    render(<OutcomeCard resolution={base} />);
    const status = screen.getByRole("status");
    const spoken = "PARTIAL. Marlowe slips the lock, but the hinge shrieks";
    expect(status).toHaveAccessibleName(spoken);
    expect(status.querySelector(".sr-only")).toHaveTextContent(spoken);
  });
});

describe("rollTrait / rollNeeded", () => {
  it("takes the trait before ' · ' and keeps attack labels whole", () => {
    expect(rollTrait(base)).toBe("WIT");
    expect(rollTrait({ ...base, testLabel: "STEALTH" })).toBe("STEALTH");
    expect(rollTrait({ ...base, testLabel: undefined })).toBeUndefined();
    expect(
      rollTrait({ ...base, testLabel: "Axe · vs Ogre", roll: { natural: 9, total: 11 } })
    ).toBe("Axe · vs Ogre");
  });

  it("needs = total − margin, undefined without a margin", () => {
    expect(rollNeeded({ natural: 12, total: 13, margin: -1 })).toBe(14);
    expect(rollNeeded({ natural: 13, total: 13, margin: 1 })).toBe(12);
    expect(rollNeeded({ natural: 20, total: 20 })).toBeUndefined();
  });

  it("a negative total (natural 1 at -2) still shows the real DC (#1289)", () => {
    // 1 − 2 = −1 against DC 14 → margin −15; flooring the total would read "needs 15"
    expect(rollNeeded({ natural: 1, total: -1, margin: -15 })).toBe(14);
    render(
      <OutcomeCard
        resolution={{
          ...base,
          tier: "critical_failure",
          roll: { natural: 1, total: -1, margin: -15 },
        }}
      />
    );
    expect(screen.getByTestId("roll-strip-needed")).toHaveTextContent("needs 14");
  });

  it("roll-under: needs = total + margin (the target), shown as ≤N", () => {
    // Engine: margin = target − total; 12 against under 45 → margin 33
    expect(rollNeeded({ natural: 12, total: 12, margin: 33, rollUnder: true })).toBe(45);
    expect(rollNeeded({ natural: 50, total: 50, margin: -5, rollUnder: true })).toBe(45);
    render(
      <OutcomeCard
        resolution={{
          ...base,
          tier: "success",
          testLabel: "STR · under 45",
          roll: { natural: 12, total: 12, margin: 33, rollUnder: true },
        }}
      />
    );
    expect(screen.getByTestId("roll-strip-test")).toHaveTextContent("STR");
    expect(screen.getByTestId("roll-strip-needed")).toHaveTextContent("needs ≤45");
  });
});
