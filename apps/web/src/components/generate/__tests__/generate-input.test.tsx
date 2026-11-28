/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GenerateInput } from "../generate-input";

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

describe("GenerateInput submit button (#998)", () => {
  it("does not import the retired PixelButton", () => {
    expect(readFileSync(join(__dirname, "..", "generate-input.tsx"), "utf8")).not.toMatch(
      /import\s[^;]*\bPixelButton\b[^;]*from\s/
    );
  });

  it("is a submit button, disabled until there is a prompt, that submits the trimmed value", () => {
    const onSubmit = vi.fn();
    render(<GenerateInput onSubmit={onSubmit} />);

    const button = screen.getByRole("button", { name: /Generate World/ });
    expect(button).toHaveAttribute("type", "submit");
    expect(button).toBeDisabled();
    expect(button.className).toContain("font-pixel");

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  a drowned city  " } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onSubmit).toHaveBeenCalledWith("a drowned city");
  });

  it("shows the generating state disabled while disabled", () => {
    render(<GenerateInput onSubmit={vi.fn()} disabled />);
    expect(screen.getByRole("button", { name: /Generating/ })).toBeDisabled();
  });
});

describe("GenerateInput keyboard submit (#1049)", () => {
  it("Enter submits the trimmed prompt", () => {
    const onSubmit = vi.fn();
    render(<GenerateInput onSubmit={onSubmit} />);
    const textbox = screen.getByRole("textbox");

    fireEvent.change(textbox, { target: { value: "  a drowned city  " } });
    fireEvent.keyDown(textbox, { key: "Enter" });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith("a drowned city");
  });

  it("Shift+Enter does not submit", () => {
    const onSubmit = vi.fn();
    render(<GenerateInput onSubmit={onSubmit} />);
    const textbox = screen.getByRole("textbox");

    fireEvent.change(textbox, { target: { value: "a drowned city" } });
    fireEvent.keyDown(textbox, { key: "Enter", shiftKey: true });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Enter does not submit an empty prompt", () => {
    const onSubmit = vi.fn();
    render(<GenerateInput onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
