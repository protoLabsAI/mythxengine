/**
 * Tests for ArchetypePortrait — solo-wizard archetype thumb.
 *
 * The component is display-only: image-gen / upload from this surface
 * was removed. Portraits ship with the world pack and are managed in
 * the world editor. These tests cover the two render paths:
 *   - imageUrl present → <img> rendered with the right src + alt
 *   - imageUrl missing → passive placeholder, no edit affordance
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { ArchetypePortrait } from "../ArchetypePortrait";

beforeEach(() => {
  // The placeholder branch renders an Icon that consults
  // useReducedMotion → window.matchMedia. jsdom doesn't ship one;
  // stub a non-matching MediaQueryList so the component mounts cleanly.
  if (typeof window !== "undefined" && !window.matchMedia) {
    window.matchMedia = (() =>
      ({
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as unknown as typeof window.matchMedia;
  }
});

describe("ArchetypePortrait", () => {
  it("renders the image when imageUrl is provided", () => {
    render(<ArchetypePortrait archetypeName="Warrior" imageUrl="/img.png" />);
    const img = screen.getByAltText("Warrior") as HTMLImageElement;
    expect(img.src).toContain("/img.png");
  });

  it("renders a passive placeholder when imageUrl is missing", () => {
    render(<ArchetypePortrait archetypeName="Warrior" />);
    expect(screen.queryByAltText("Warrior")).not.toBeInTheDocument();
    // No "Add" / "Edit" affordance — the image-gen path was removed.
    expect(screen.queryByText(/^add$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^edit$/i)).not.toBeInTheDocument();
  });

  it("does not expose any clickable buttons (display-only)", () => {
    render(<ArchetypePortrait archetypeName="Warrior" imageUrl="/img.png" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
