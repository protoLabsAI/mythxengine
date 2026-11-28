/**
 * Component tests for DiceDisplay's outcome pills.
 *
 * The crit, fumble and result pills render through GlyphKit Badge
 * (warning / error / success at the small size) and appear under the
 * same conditions as before.
 *
 * @vitest-environment jsdom
 */

import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { DiceDisplay } from "../DiceDisplay";

const BASE = { expression: "1d20", rolls: [12], total: 12 };

describe("DiceDisplay pills", () => {
  it("renders CRIT! as a small warning Badge on a critical success", () => {
    render(<DiceDisplay {...BASE} critical="success" success />);
    const pill = screen.getByText("CRIT!");
    expect(pill.className).toContain("text-[var(--warning)]");
    expect(pill.className).toContain("px-1.5");
    expect(pill.className).not.toContain("text-[8px]");
    expect(screen.queryByText("SUCCESS")).toBeNull();
  });

  it("renders FUMBLE as a small error Badge on a critical failure", () => {
    render(<DiceDisplay {...BASE} critical="failure" success={false} />);
    const pill = screen.getByText("FUMBLE");
    expect(pill.className).toContain("text-[var(--error)]");
    expect(pill.className).toContain("px-1.5");
    expect(screen.queryByText("FAILURE")).toBeNull();
  });

  it("renders SUCCESS as a small success Badge without a critical", () => {
    render(<DiceDisplay {...BASE} success />);
    const pill = screen.getByText("SUCCESS");
    expect(pill.className).toContain("text-[var(--success)]");
    expect(pill.className).toContain("px-1.5");
  });

  it("renders FAILURE as a small error Badge without a critical", () => {
    render(<DiceDisplay {...BASE} success={false} />);
    expect(screen.getByText("FAILURE").className).toContain("text-[var(--error)]");
  });

  it("renders no pill when neither success nor critical is set", () => {
    render(<DiceDisplay {...BASE} />);
    for (const label of ["CRIT!", "FUMBLE", "SUCCESS", "FAILURE"]) {
      expect(screen.queryByText(label)).toBeNull();
    }
  });
});
