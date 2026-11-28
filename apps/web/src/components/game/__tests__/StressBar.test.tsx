/**
 * StressBar's numeric value sits at the type floor (#998): text the
 * player reads is never smaller than --typo-label.
 *
 * @vitest-environment jsdom
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { StressBar } from "../StressBar";

afterEach(cleanup);

describe("StressBar type floor", () => {
  it.each(["default", "compact"] as const)("renders the %s value at --typo-label", (variant) => {
    render(<StressBar current={4} max={9} variant={variant} />);
    const value = screen.getByText("4/9");
    expect(value.className).toContain("text-[length:var(--typo-label)]");
    expect(value.className).not.toMatch(/text-\[\d+px\]/);
  });

  it("never shows a value in the mini variant", () => {
    render(<StressBar current={4} max={9} variant="mini" />);
    expect(screen.queryByText("4/9")).toBeNull();
  });
});
