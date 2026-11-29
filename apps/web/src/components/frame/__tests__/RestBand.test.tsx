// @vitest-environment jsdom
/**
 * RestBand — the safe haven's recovery options. Clicking an option fires
 * `onSelect` with its id, and a disabled band takes no picks (#1328).
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameRest } from "@mythxengine/types";
import { RestBand } from "../bands/RestBand";

const rest: FrameRest = {
  haven: "The Lamplighter's Loft",
  options: [
    { id: "short", label: "Short rest", cost: "1 hour", effect: "Recover 2 stress" },
    { id: "long", label: "Long rest", cost: "8 hours · tick Tide clock", effect: "Full HP" },
    { id: "watch", label: "Keep watch", cost: "", effect: "Spot trouble" },
  ],
  campEvent: "A gull taps at the shutter, a note tied to its leg.",
};

afterEach(cleanup);

const option = (name: RegExp) => screen.getByRole("button", { name });

describe("RestBand", () => {
  it("renders the haven, each option's effect and cost, and the camp event", () => {
    render(<RestBand rest={rest} />);
    expect(screen.getByText("Safe Haven — The Lamplighter's Loft")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(option(/Long rest/)).toHaveTextContent("Full HP");
    expect(option(/Long rest/)).toHaveTextContent("8 hours · tick Tide clock");
    // An option with no cost shows a dash, not an empty column.
    expect(option(/Keep watch/)).toHaveTextContent("—");
    expect(screen.getByText(/A gull taps at the shutter/)).toBeInTheDocument();
  });

  it("fires onSelect with the chosen option's id", () => {
    const onSelect = vi.fn();
    render(<RestBand rest={rest} onSelect={onSelect} />);
    fireEvent.click(option(/Long rest/));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("long");
    fireEvent.click(option(/Short rest/));
    expect(onSelect).toHaveBeenLastCalledWith("short");
  });

  it("takes no picks while disabled", () => {
    const onSelect = vi.fn();
    render(<RestBand rest={rest} onSelect={onSelect} disabled />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toBeDisabled();
      fireEvent.click(b);
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("enables every option when not disabled", () => {
    render(<RestBand rest={rest} onSelect={() => {}} />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toBeEnabled();
    }
  });

  it("omits the camp event when there is none", () => {
    render(<RestBand rest={{ ...rest, campEvent: undefined }} />);
    expect(screen.queryByText(/✦/)).not.toBeInTheDocument();
  });
});
