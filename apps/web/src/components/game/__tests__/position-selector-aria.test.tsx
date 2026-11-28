/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { EffectLevel, Position } from "@mythxengine/types";
import { EffectSelector, PositionSelector } from "../PositionSelector";

afterEach(() => {
  cleanup();
});

const VARIANTS = ["default", "compact", "buttons"] as const;

const POSITIONS: ReadonlyArray<{ value: Position; label: string }> = [
  { value: "controlled", label: "Controlled" },
  { value: "risky", label: "Risky" },
  { value: "desperate", label: "Desperate" },
];

const EFFECTS: ReadonlyArray<{ value: EffectLevel; label: string }> = [
  { value: "limited", label: "Limited" },
  { value: "standard", label: "Standard" },
  { value: "great", label: "Great" },
];

describe.each(VARIANTS)("PositionSelector %s variant aria-pressed (#1049)", (variant) => {
  it.each(POSITIONS)("marks only $label as pressed when selected", ({ value }) => {
    render(<PositionSelector value={value} onChange={vi.fn()} variant={variant} />);
    for (const option of POSITIONS) {
      expect(screen.getByRole("button", { name: new RegExp(option.label) })).toHaveAttribute(
        "aria-pressed",
        String(option.value === value)
      );
    }
  });

  it("follows the selection when the value changes", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <PositionSelector value="risky" onChange={onChange} variant={variant} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Desperate/ }));
    expect(onChange).toHaveBeenCalledWith("desperate");

    rerender(<PositionSelector value="desperate" onChange={onChange} variant={variant} />);
    expect(screen.getByRole("button", { name: /Desperate/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: /Risky/ })).toHaveAttribute("aria-pressed", "false");
  });
});

describe.each(VARIANTS)("EffectSelector %s variant aria-pressed (#1049)", (variant) => {
  it.each(EFFECTS)("marks only $label as pressed when selected", ({ value }) => {
    render(<EffectSelector value={value} onChange={vi.fn()} variant={variant} />);
    for (const option of EFFECTS) {
      expect(screen.getByRole("button", { name: new RegExp(option.label) })).toHaveAttribute(
        "aria-pressed",
        String(option.value === value)
      );
    }
  });

  it("follows the selection when the value changes", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <EffectSelector value="standard" onChange={onChange} variant={variant} />
    );
    fireEvent.click(screen.getByRole("button", { name: /Great/ }));
    expect(onChange).toHaveBeenCalledWith("great");

    rerender(<EffectSelector value="great" onChange={onChange} variant={variant} />);
    expect(screen.getByRole("button", { name: /Great/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Standard/ })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });
});
