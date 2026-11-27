/** @vitest-environment jsdom */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { WizardProgress } from "../WizardProgress";
import { SetupFailureNotice } from "../SetupFailureNotice";
import { initialWizardState, type WizardState } from "../types";
import type { SoloSetupFailure } from "../setup";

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

describe("solo-wizard buttons (#998)", () => {
  it("no solo-wizard component imports the retired PixelButton", () => {
    const dir = join(__dirname, "..");
    const offenders = readdirSync(dir)
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) => readFileSync(join(dir, file), "utf8").includes("PixelButton"));
    expect(offenders).toEqual([]);
  });

  it("WizardProgress step targets are non-submitting buttons that navigate", () => {
    const state: WizardState = {
      ...initialWizardState,
      step: 3,
      worldId: "amber-coast",
      archetypeId: "void-witch",
    };
    const onStepClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    const { container } = render(
      <form>
        <WizardProgress state={state} onStepClick={onStepClick} />
      </form>
    );
    container.querySelector("form")?.addEventListener("submit", onSubmit);

    const step1 = screen.getByRole("button", { name: /Go to step 1/ });
    expect(step1).toHaveAttribute("type", "button");
    fireEvent.click(step1);
    expect(onStepClick).toHaveBeenCalledWith(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("SetupFailureNotice retry is a GlyphKit Button that calls onRetry", () => {
    const failure: SoloSetupFailure = {
      step: "session",
      reason: "network",
      status: null,
      companionName: null,
      saved: { session: false, character: false, companions: 0, companionsPlanned: 0 },
    };
    const onRetry = vi.fn();
    render(<SetupFailureNotice failure={failure} onRetry={onRetry} onDismiss={vi.fn()} />);

    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toHaveAttribute("type", "button");
    expect(retry.className).toContain("font-pixel");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
