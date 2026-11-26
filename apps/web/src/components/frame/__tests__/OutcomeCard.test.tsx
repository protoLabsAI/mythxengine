// @vitest-environment jsdom
/**
 * OutcomeCard stakes line: position and effect chips in worlds that
 * frame rolls by them, and just the test label in worlds that don't
 * (mechanics.fitd.positionEffect off, #789).
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameResolution } from "@mythxengine/types";
import { OutcomeCard } from "../OutcomeCard";

const base: FrameResolution = {
  tier: "failure",
  summary: "Marlowe failed at WIT",
  testLabel: "WIT · DC 14",
  roll: { natural: 4, total: 8, margin: -6 },
  gmMoves: [],
  clocksTicked: [],
  pushAvailable: false,
};

afterEach(cleanup);

describe("OutcomeCard stakes", () => {
  it("shows position and effect when the resolution has them", () => {
    render(<OutcomeCard resolution={{ ...base, position: "desperate", effect: "great" }} />);
    expect(screen.getByText("desperate")).toBeInTheDocument();
    expect(screen.getByText("great")).toBeInTheDocument();
  });

  it("shows only the test label without them", () => {
    render(<OutcomeCard resolution={base} />);
    expect(screen.getByText("WIT · DC 14")).toBeInTheDocument();
    for (const chip of ["risky", "standard", "controlled", "desperate"]) {
      expect(screen.queryByText(chip)).not.toBeInTheDocument();
    }
  });
});

describe("OutcomeCard tier banner tokens", () => {
  /** The tier banner is the card root's first child. */
  const banner = (container: HTMLElement) =>
    container.firstElementChild?.firstElementChild as HTMLElement;

  const FILLED: Array<[FrameResolution["tier"], string]> = [
    ["critical_success", "text-[var(--outcome-critical-success-foreground)]"],
    ["success", "text-[var(--outcome-success-foreground)]"],
  ];

  it.each(FILLED)("%s banner text uses its on-tier foreground token", (tier, cls) => {
    const { container } = render(<OutcomeCard resolution={{ ...base, tier }} />);
    expect(banner(container)).toHaveClass(cls);
  });

  it.each([
    ["partial", "text-[var(--outcome-partial,var(--warning))]"],
    ["failure", "text-[var(--outcome-failure,var(--error))]"],
    ["critical_failure", "text-[var(--outcome-critical-failure,var(--error))]"],
  ] as Array<[FrameResolution["tier"], string]>)(
    "%s banner keeps its tier-coloured text",
    (tier, cls) => {
      const { container } = render(<OutcomeCard resolution={{ ...base, tier }} />);
      expect(banner(container)).toHaveClass(cls);
    }
  );

  it("critical_failure banner sits on the page background, not black", () => {
    const { container } = render(
      <OutcomeCard resolution={{ ...base, tier: "critical_failure" }} />
    );
    expect(banner(container)).toHaveClass("bg-[var(--background)]");
    expect(banner(container)).toHaveClass("border-[var(--outcome-critical-failure,var(--error))]");
  });

  it.each(["critical_success", "success", "partial", "failure", "critical_failure"] as const)(
    "%s card carries no text-black / bg-black class anywhere",
    (tier) => {
      const { container } = render(
        <OutcomeCard
          resolution={{
            ...base,
            tier,
            pushed: { bonus: 3, stressCost: 2, traumaGained: "Haunted" },
            resistable: { severity: "2 harm — hook" },
          }}
        />
      );
      expect(container.querySelector('[class*="text-black"], [class*="bg-black"]')).toBeNull();
    }
  );

  it("trauma and RESIST chips fill with the failure tier and its foreground", () => {
    render(
      <OutcomeCard
        resolution={{
          ...base,
          pushed: { bonus: 3, stressCost: 2, traumaGained: "Haunted" },
          resistable: { severity: "2 harm — hook" },
        }}
      />
    );
    for (const text of ["TRAUMA — Haunted", "RESIST?"]) {
      const chip = screen.getByText(text);
      expect(chip).toHaveClass("bg-[var(--outcome-failure)]");
      expect(chip).toHaveClass("text-[var(--outcome-failure-foreground)]");
    }
  });
});
