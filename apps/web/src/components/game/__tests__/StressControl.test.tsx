/**
 * #1067: StressControl's click-to-mutate logic. A click on a filled segment
 * lowers stress to that segment's index; a click on an empty segment raises
 * it to include that segment. Without onChange the bar is read-only.
 *
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { StressControl } from "../StressBar";

afterEach(cleanup);

function segments(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(".border-2"));
}

describe("StressControl", () => {
  it("renders one segment per point of max", () => {
    const { container } = render(<StressControl current={3} max={9} onChange={vi.fn()} />);
    expect(segments(container)).toHaveLength(9);
  });

  it("clicking a filled segment lowers stress to that segment's index", () => {
    const onChange = vi.fn();
    const { container } = render(<StressControl current={3} max={9} onChange={onChange} />);
    fireEvent.click(segments(container)[0]!);
    expect(onChange).toHaveBeenLastCalledWith(0);
    fireEvent.click(segments(container)[2]!);
    expect(onChange).toHaveBeenLastCalledWith(2);
  });

  it("clicking an empty segment raises stress up to and including it", () => {
    const onChange = vi.fn();
    const { container } = render(<StressControl current={3} max={9} onChange={onChange} />);
    fireEvent.click(segments(container)[3]!);
    expect(onChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(segments(container)[5]!);
    expect(onChange).toHaveBeenLastCalledWith(6);
  });

  it("never goes past max: the last segment sets stress to max", () => {
    const onChange = vi.fn();
    const { container } = render(<StressControl current={0} max={6} onChange={onChange} />);
    fireEvent.click(segments(container)[5]!);
    expect(onChange).toHaveBeenLastCalledWith(6);
  });

  it("without onChange the bar is read-only: no pointer cursor and clicks do nothing", () => {
    const { container } = render(<StressControl current={3} max={9} />);
    for (const seg of segments(container)) {
      expect(seg.className).not.toContain("cursor-pointer");
    }
    expect(() => fireEvent.click(segments(container)[4]!)).not.toThrow();
  });
});
