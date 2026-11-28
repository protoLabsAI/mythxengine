/** @vitest-environment jsdom */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SetupFailureNotice } from "../SetupFailureNotice";
import { WizardProgress } from "../WizardProgress";
import { initialWizardState, type WizardState } from "../types";
import type { SoloSetupFailure } from "../setup";

/** #998: these solo-wizard files use GlyphKit `Button` (or a native button), never PixelButton. */
const wizardDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATED = ["SetupFailureNotice.tsx", "WizardProgress.tsx", "WorldSelectionStep.tsx"];

afterEach(() => {
  cleanup();
});

describe("solo-wizard buttons (#998)", () => {
  it.each(MIGRATED)("%s does not import PixelButton", (file) => {
    const source = readFileSync(resolve(wizardDir, file), "utf8");
    expect(source).not.toMatch(/import\s[^;]*\bPixelButton\b[^;]*from\s/);
    expect(source).not.toMatch(/@mythxengine\/glyphkit\/motion/);
  });

  it("failure notice retry is a non-submitting button that resumes setup", () => {
    const onRetry = vi.fn();
    const failure: SoloSetupFailure = {
      step: "session",
      reason: "server",
      status: 503,
      companionName: null,
      saved: { session: false, character: false, companions: 0, companionsPlanned: 0 },
    };
    render(<SetupFailureNotice failure={failure} onRetry={onRetry} onDismiss={vi.fn()} />);
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toHaveAttribute("type", "button");
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("progress step dots stay native, labelled, non-submitting buttons", () => {
    const onStepClick = vi.fn();
    const state: WizardState = {
      ...initialWizardState,
      step: 2,
      worldId: "w",
      worldName: "World",
    };
    render(<WizardProgress state={state} onStepClick={onStepClick} />);
    const back = screen.getByRole("button", { name: "Go to step 1: World" });
    expect(back).toHaveAttribute("type", "button");
    fireEvent.click(back);
    expect(onStepClick).toHaveBeenCalledExactlyOnceWith(1);
    // Only completed, non-current steps are clickable.
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
