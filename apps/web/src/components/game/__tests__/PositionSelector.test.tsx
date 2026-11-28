/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { EffectSelector, PositionSelector } from "../PositionSelector";

beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PositionSelector / EffectSelector buttons variant (#998)", () => {
  it("does not import the retired PixelButton", () => {
    expect(readFileSync(join(__dirname, "..", "PositionSelector.tsx"), "utf8")).not.toMatch(
      /import\s[^;]*\bPixelButton\b[^;]*from\s/
    );
  });

  it("position options are non-submitting toggle buttons with aria-pressed", () => {
    const onChange = vi.fn();
    const onFormSubmit = vi.fn((event: Event) => event.preventDefault());
    const { container } = render(
      <form>
        <PositionSelector value="risky" onChange={onChange} variant="buttons" />
      </form>
    );
    container.querySelector("form")?.addEventListener("submit", onFormSubmit);

    const risky = screen.getByRole("button", { name: "Risky" });
    const desperate = screen.getByRole("button", { name: "Desperate" });
    expect(risky).toHaveAttribute("type", "button");
    expect(risky).toHaveAttribute("aria-pressed", "true");
    expect(desperate).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(desperate);
    expect(onChange).toHaveBeenCalledWith("desperate");
    expect(onFormSubmit).not.toHaveBeenCalled();
  });

  it("effect options honour disabled and mark the selected level", () => {
    const onChange = vi.fn();
    render(<EffectSelector value="great" onChange={onChange} variant="buttons" disabled />);

    const great = screen.getByRole("button", { name: "Great" });
    expect(great).toHaveAttribute("aria-pressed", "true");
    expect(great).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Limited" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
