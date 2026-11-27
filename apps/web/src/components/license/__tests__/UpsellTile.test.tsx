/**
 * UpsellTile's buy button is a GlyphKit `Button` (#998): it renders the
 * pixel variant at the size matching the tile layout and still opens the
 * pricing page on click.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { UpsellTile } from "../UpsellTile";

beforeEach(() => {
  if (!window.matchMedia) {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("UpsellTile buy button", () => {
  it("renders the GlyphKit pixel Button at default size and opens pricing", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<UpsellTile gate="generate_new_world" />);

    const buy = screen.getByRole("button", { name: /buy lifetime/i });
    expect(buy.getAttribute("type")).toBe("button");
    expect(buy.className).toContain("shadow-pixel-hard");
    expect(buy.className).toContain("h-9");
    expect(buy.className).toContain("font-pixel");

    fireEvent.click(buy);
    expect(open).toHaveBeenCalledWith(
      expect.stringContaining("http"),
      "_blank",
      "noopener,noreferrer"
    );
  });

  it("uses the small Button size in compact mode", () => {
    render(<UpsellTile gate="generate_new_world" compact />);
    const buy = screen.getByRole("button", { name: /buy lifetime/i });
    expect(buy.className).toContain("h-8");
    expect(buy.className).toContain("shadow-pixel-hard");
  });
});
