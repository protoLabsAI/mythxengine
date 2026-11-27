/**
 * Component tests for TraumaBadge.
 *
 * Compact (HUD) mode opens the trauma list in a GlyphKit Popover: click
 * the badge to open, Escape or an outside click to close. Full mode
 * renders the list inline.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { TraumaBadge, type TraumaEntry } from "../TraumaBadge";

const TRAUMA: TraumaEntry[] = [
  { id: "t1", name: "Haunted", description: "Sees the drowned at every dock" },
  { id: "t2", name: "Cold" },
];

describe("TraumaBadge (compact)", () => {
  it("opens the trauma list on click and closes it on Escape", () => {
    render(<TraumaBadge trauma={TRAUMA} compact />);
    const badge = screen.getByRole("button", { name: "2 trauma — click to expand" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(badge).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(badge);
    const list = screen.getByRole("dialog");
    expect(list).toHaveTextContent("Haunted");
    expect(list).toHaveTextContent("Sees the drowned at every dock");
    expect(list).toHaveTextContent("Cold");
    expect(badge).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(badge).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on a click outside the badge and list", () => {
    render(
      <div>
        <span>outside</span>
        <TraumaBadge trauma={TRAUMA} compact />
      </div>
    );
    fireEvent.click(screen.getByRole("button", { name: /trauma/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("toggles closed when the badge is clicked again", () => {
    render(<TraumaBadge trauma={TRAUMA} compact />);
    const badge = screen.getByRole("button", { name: /trauma/i });
    fireEvent.click(badge);
    fireEvent.click(badge);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders nothing without trauma", () => {
    const { container } = render(<TraumaBadge trauma={[]} compact />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TraumaBadge (full)", () => {
  it("renders the list inline with no popover", () => {
    render(<TraumaBadge trauma={TRAUMA} />);
    expect(screen.getByText("Haunted")).toBeInTheDocument();
    expect(screen.getByText("Cold")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
