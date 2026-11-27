// @vitest-environment jsdom
/**
 * InitialsAvatar / FramePortrait — the frame surface's numeric-size
 * wrappers over GlyphKit's `Avatar` (#982).
 */
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { FramePortrait, InitialsAvatar } from "../InitialsAvatar";

afterEach(cleanup);

describe("InitialsAvatar", () => {
  it("renders the name's initials, hidden from assistive tech", () => {
    const { container } = render(<InitialsAvatar name="Jack Rourke" />);
    const avatar = container.firstElementChild as HTMLElement;
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar).toHaveTextContent("JR");
    // Decorative: not exposed as an image to the accessibility tree.
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("applies the numeric size as width and height", () => {
    const { container } = render(<InitialsAvatar name="Rook" size={48} />);
    const avatar = container.firstElementChild as HTMLElement;
    expect(avatar.style.width).toBe("48px");
    expect(avatar.style.height).toBe("48px");
    expect(avatar.style.fontSize).toBe("12px");
  });

  it("defaults to 36px", () => {
    const { container } = render(<InitialsAvatar name="Rook" />);
    const avatar = container.firstElementChild as HTMLElement;
    expect(avatar.style.width).toBe("36px");
    expect(avatar.style.height).toBe("36px");
  });
});

describe("FramePortrait", () => {
  it("renders the portrait image labelled with the name when a url is given", () => {
    const { container } = render(<FramePortrait url="/media/rook.png" name="Jack Rourke" size={64} />);
    const portrait = screen.getByRole("img", { name: "Jack Rourke" });
    expect(portrait.style.width).toBe("64px");
    expect(portrait.style.height).toBe("64px");
    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    expect(image).toHaveAttribute("src", "/media/rook.png");
    expect(portrait).not.toHaveTextContent("JR");
  });

  it("falls back to initials when the url is null", () => {
    const { container } = render(<FramePortrait url={null} name="Jack Rourke" />);
    const portrait = screen.getByRole("img", { name: "Jack Rourke" });
    expect(portrait).toHaveTextContent("JR");
    expect(container.querySelector("img")).toBeNull();
  });
});
