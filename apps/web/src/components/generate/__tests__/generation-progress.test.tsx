/**
 * GenerationProgress's "Try Again" is a GlyphKit `Button` (#998): the
 * destructive variant supplies the error background the old PixelButton
 * hand-rolled, and the click still reloads the page.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GenerationProgress } from "../generation-progress";

const originalLocation = window.location;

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
  Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
});

describe("GenerationProgress error state", () => {
  it("renders Try Again as the destructive GlyphKit Button and reloads on click", () => {
    const reload = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...originalLocation, reload },
    });

    render(
      <GenerationProgress status={{ phase: "error", message: "Something broke", error: "boom" }} />
    );

    const retry = screen.getByRole("button", { name: "Try Again" });
    expect(retry.getAttribute("type")).toBe("button");
    expect(retry.className).toContain("bg-[var(--error)]");
    expect(retry.className).toContain("font-pixel");

    fireEvent.click(retry);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
