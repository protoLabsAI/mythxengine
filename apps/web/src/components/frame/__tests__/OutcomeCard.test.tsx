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
