/**
 * Component tests for TraumaBadge.
 *
 * Compact (HUD) mode opens the trauma list in a GlyphKit Popover: click
 * the badge to open, Escape or an outside click to close. Full mode
 * renders the list inline.
 *
 * @vitest-environment jsdom
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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

  it("tints the badge background from --error via color-mix, like GlyphKit Alert", () => {
    render(<TraumaBadge trauma={TRAUMA} compact />);
    const badge = screen.getByRole("button", { name: /trauma/i });
    expect(badge).toHaveClass("bg-[color-mix(in_srgb,var(--error)_10%,transparent)]");
    expect(badge.className).not.toContain("bg-[var(--error)]/10");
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

describe("TraumaBadge source", () => {
  it("contains no rgba() or hex colour literal — colours come from theme tokens", () => {
    const source = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), "../TraumaBadge.tsx"),
      "utf8"
    );
    expect(source).not.toMatch(/rgba?\(/);
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });
});
