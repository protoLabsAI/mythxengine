// @vitest-environment jsdom
/**
 * ShopBand — the shop's item grid. Selection is controlled: clicking an
 * item fires `onSelect` with its id, the selected item shows aria-pressed,
 * and a disabled band takes no picks (#1328).
 */
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import type { FrameShop } from "@mythxengine/types";
import { ShopBand } from "../bands/ShopBand";

const shop: FrameShop = {
  shopName: "The Rusted Anchor",
  keeperName: "Old Wren",
  keeperPortraitUrl: null,
  playerGold: 42,
  flavor: "Mind the barnacles.",
  items: [
    { id: "rope", name: "Rope", price: 2, rarity: "common", blurb: "Fifty feet, tarred" },
    { id: "lantern", name: "Storm Lantern", price: 12, rarity: "uncommon", blurb: "" },
    { id: "compass", name: "Drowned Compass", price: 40, rarity: "rare", blurb: "" },
  ],
};

afterEach(cleanup);

const item = (name: RegExp) => screen.getByRole("button", { name });

describe("ShopBand", () => {
  it("renders the shop name, gold, items with prices and the keeper's flavor", () => {
    render(<ShopBand shop={shop} />);
    expect(screen.getByText("The Rusted Anchor")).toBeInTheDocument();
    expect(screen.getByText("42g")).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(item(/Storm Lantern/)).toHaveTextContent("12g");
    expect(screen.getByText(/Mind the barnacles\./)).toBeInTheDocument();
  });

  it("fires onSelect with the chosen item's id", () => {
    const onSelect = vi.fn();
    render(<ShopBand shop={shop} onSelect={onSelect} />);
    fireEvent.click(item(/Storm Lantern/));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("lantern");
    fireEvent.click(item(/Rope/));
    expect(onSelect).toHaveBeenLastCalledWith("rope");
  });

  it("shows aria-pressed on the selected item only", () => {
    const { rerender } = render(<ShopBand shop={shop} selectedId="compass" />);
    expect(item(/Drowned Compass/)).toHaveAttribute("aria-pressed", "true");
    expect(item(/Rope/)).toHaveAttribute("aria-pressed", "false");
    expect(item(/Storm Lantern/)).toHaveAttribute("aria-pressed", "false");
    rerender(<ShopBand shop={shop} selectedId="rope" />);
    expect(item(/Rope/)).toHaveAttribute("aria-pressed", "true");
    expect(item(/Drowned Compass/)).toHaveAttribute("aria-pressed", "false");
  });

  it("presses nothing with no selection", () => {
    render(<ShopBand shop={shop} selectedId={null} />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("takes no picks while disabled", () => {
    const onSelect = vi.fn();
    render(<ShopBand shop={shop} onSelect={onSelect} disabled />);
    for (const b of screen.getAllByRole("button")) {
      expect(b).toBeDisabled();
      fireEvent.click(b);
    }
    expect(onSelect).not.toHaveBeenCalled();
  });
});
