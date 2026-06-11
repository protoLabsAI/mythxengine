// @vitest-environment jsdom
/**
 * ParserInput stakes-chips tests — actions with structured stakes show
 * position (color-coded), effect, and the test line on the button, so
 * the player reads the risk BEFORE committing (feel-report §(b)1).
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { SuggestedAction } from "@mythxengine/types";
import { ParserInput } from "../ParserInput";

afterEach(cleanup);

describe("ParserInput — stakes chips", () => {
  it("renders position, effect, and the test line for staked actions", () => {
    const actions: SuggestedAction[] = [
      {
        id: "press",
        label: "Press Dr. Kross",
        kind: "custom",
        stakes: {
          position: "risky",
          effect: "standard",
          ability: "WIT",
          difficulty: "hard",
        },
        disabled: false,
      },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("Press Dr. Kross", { exact: false })).toBeDefined();
    expect(screen.getByText("risky")).toBeDefined();
    expect(screen.getByText("standard")).toBeDefined();
    expect(screen.getByText("WIT · hard")).toBeDefined();
  });

  it("prefers skill over ability in the test line and omits it when absent", () => {
    const actions: SuggestedAction[] = [
      {
        id: "sneak",
        label: "Slip past",
        kind: "move",
        stakes: { position: "desperate", effect: "limited", ability: "AGI", skill: "stealth" },
        disabled: false,
      },
      {
        id: "flee",
        label: "Flee",
        kind: "move",
        stakes: { position: "desperate", effect: "limited" },
        disabled: false,
      },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("stealth")).toBeDefined();
    expect(screen.getAllByText("desperate")).toHaveLength(2);
  });

  it("renders plain buttons for actions without stakes", () => {
    const actions: SuggestedAction[] = [
      { id: "item", label: "Item", kind: "use_item", disabled: false },
    ];
    render(<ParserInput actions={actions} allowFreeText onSubmit={() => {}} />);

    expect(screen.getByText("Item")).toBeDefined();
    expect(screen.queryByText("risky")).toBeNull();
  });
});
