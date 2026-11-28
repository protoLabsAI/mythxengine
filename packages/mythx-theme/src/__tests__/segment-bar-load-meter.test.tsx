// @vitest-environment jsdom
/**
 * PixelSegmentBar load meter (#863 prototype C): `capacity` draws a
 * capacity mark, spills value past it as hatched `--error` segments and
 * flags the root; `meter` exposes the bar as an ARIA meter. `preview`
 * still follows `value` with a capacity set.
 *
 * Same recording mock as segment-bar-preview.test.tsx: `motion.div` becomes
 * a plain div recording its animate/variants props, and `useReducedMotion`
 * is driven by a flag.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";

const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock("../motion/hooks/useReducedMotion.js", () => ({
  useReducedMotion: () => reducedMotion.value,
  getReducedMotionPreference: () => reducedMotion.value,
}));

vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framer-motion")>();
  type RecordingProps = React.HTMLAttributes<HTMLDivElement> & {
    variants?: Record<string, unknown>;
    animate?: unknown;
    initial?: unknown;
    custom?: unknown;
  };
  const RecordingDiv = React.forwardRef<HTMLDivElement, RecordingProps>(function RecordingDiv(
    { variants, animate, initial: _initial, custom: _custom, ...rest },
    ref
  ) {
    return (
      <div
        ref={ref}
        {...rest}
        data-motion-animate={animate === undefined ? undefined : String(animate)}
        data-motion-variants={variants ? Object.keys(variants).join(",") : undefined}
      />
    );
  });
  return { ...actual, motion: { ...actual.motion, div: RecordingDiv } };
});

const { PixelSegmentBar } = await import("../motion/components/PixelStatusBar.js");

afterEach(() => {
  cleanup();
  reducedMotion.value = false;
});

function renderBar(props: React.ComponentProps<typeof PixelSegmentBar>) {
  const { container } = render(<PixelSegmentBar {...props} />);
  const root = container.firstElementChild as HTMLElement;
  const children = Array.from(root.children) as HTMLElement[];
  const segments = children.filter((c) => c.dataset.capacityMark !== "true");
  const marks = children.filter((c) => c.dataset.capacityMark === "true");
  return { container, root, children, segments, marks };
}

const FILLED =
  '<div style="width: 16px; height: 16px; background-color: currentcolor; border: 2px solid currentcolor;" data-motion-animate="filled" data-motion-variants="empty,filled,depleting"></div>';
const EMPTY =
  '<div style="width: 16px; height: 16px; background-color: transparent; border: 2px solid currentcolor;" data-motion-animate="empty" data-motion-variants="empty,filled,depleting"></div>';

describe("PixelSegmentBar capacity", () => {
  it("renders capacity segments with no over-capacity flag at or under capacity", () => {
    const { root, children, segments, marks } = renderBar({ value: 10, max: 14, capacity: 14 });
    expect(segments).toHaveLength(14);
    expect(root.dataset.overCapacity).toBe("false");
    expect(root.dataset.capacity).toBe("14");
    segments.slice(0, 10).forEach((s) => expect(s.outerHTML).toBe(FILLED));
    segments.slice(10).forEach((s) => expect(s.outerHTML).toBe(EMPTY));
    // The mark sits after segment 14 — the bar's right edge here.
    expect(marks).toHaveLength(1);
    expect(children.indexOf(marks[0]!)).toBe(14);
  });

  it("spills value past capacity: 16 segments, mark after 14, 15-16 hatched --error", () => {
    const { root, children, segments, marks } = renderBar({ value: 16, max: 14, capacity: 14 });
    expect(segments).toHaveLength(16);
    expect(root.dataset.overCapacity).toBe("true");

    expect(marks).toHaveLength(1);
    const mark = marks[0]!;
    expect(children.indexOf(mark)).toBe(14);
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(mark.style.width).toBe("var(--border-medium, 2px)");
    expect(mark.style.backgroundColor).toBe("var(--foreground-secondary)");

    segments.slice(0, 14).forEach((s) => expect(s.outerHTML).toBe(FILLED));
    for (const s of segments.slice(14)) {
      expect(s.dataset.overCapacity).toBe("true");
      expect(s.style.backgroundImage).toContain("repeating-linear-gradient");
      expect(s.style.backgroundImage).toContain("var(--error)");
      expect(s.style.border).toContain("var(--error)");
      expect(s.outerHTML).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    }
  });

  it("renders the hatch statically under reduced motion", () => {
    reducedMotion.value = true;
    const { root, segments } = renderBar({ value: 16, max: 14, capacity: 14 });
    expect(root.dataset.overCapacity).toBe("true");
    for (const s of segments) {
      expect(s.dataset.motionAnimate).toBeUndefined();
      expect(s.dataset.motionVariants).toBeUndefined();
    }
    expect(segments[15]!.style.backgroundImage).toContain("var(--error)");
  });

  it("tells a custom renderSegment which segments are over capacity", () => {
    const over: boolean[] = [];
    render(
      <PixelSegmentBar
        value={5}
        max={3}
        capacity={3}
        renderSegment={({ index, overCapacity }) => {
          over[index] = overCapacity;
          return <span key={index} />;
        }}
      />
    );
    expect(over).toEqual([false, false, false, true, true]);
  });
});

describe("PixelSegmentBar meter", () => {
  it("exposes role=meter with aria-value* under capacity", () => {
    const { root } = renderBar({ value: 10, max: 20, capacity: 14, meter: { label: "Load" } });
    expect(root.getAttribute("role")).toBe("meter");
    expect(root.getAttribute("aria-label")).toBe("Load");
    expect(root.getAttribute("aria-valuemin")).toBe("0");
    expect(root.getAttribute("aria-valuemax")).toBe("14");
    expect(root.getAttribute("aria-valuenow")).toBe("10");
    expect(root.getAttribute("aria-valuetext")).toBe("10 of 14");
  });

  it("says over-encumbered past capacity", () => {
    const { root } = renderBar({ value: 16, max: 14, capacity: 14, meter: { label: "Load" } });
    expect(root.getAttribute("aria-valuenow")).toBe("16");
    expect(root.getAttribute("aria-valuemax")).toBe("14");
    expect(root.getAttribute("aria-valuetext")).toBe("Over-encumbered, 16 of 14");
  });

  it("falls back to max without capacity", () => {
    const { root, marks } = renderBar({ value: 3, max: 8, meter: { label: "Stress" } });
    expect(marks).toHaveLength(0);
    expect(root.getAttribute("role")).toBe("meter");
    expect(root.getAttribute("aria-valuemax")).toBe("8");
    expect(root.getAttribute("aria-valuetext")).toBe("3 of 8");
  });

  it("adds no role without meter", () => {
    const { root } = renderBar({ value: 16, max: 14, capacity: 14 });
    expect(root.hasAttribute("role")).toBe(false);
    expect(root.hasAttribute("aria-valuenow")).toBe(false);
  });
});

describe("PixelSegmentBar preview with capacity", () => {
  it("previews the next segments after value, under capacity", () => {
    const { root, segments } = renderBar({ value: 10, max: 14, capacity: 14, preview: 2 });
    expect(segments).toHaveLength(14);
    const previewIdx = segments.flatMap((s, i) => (s.dataset.preview === "true" ? [i] : []));
    expect(previewIdx).toEqual([10, 11]);
    expect(root.dataset.previewOverflow).toBe("false");
    expect(root.dataset.overCapacity).toBe("false");
  });

  it("extends the bar past capacity when the preview would over-encumber", () => {
    const { root, children, segments } = renderBar({
      value: 13,
      max: 14,
      capacity: 14,
      preview: 3,
    });
    expect(segments).toHaveLength(16);
    const previewIdx = segments.flatMap((s, i) => (s.dataset.preview === "true" ? [i] : []));
    expect(previewIdx).toEqual([13, 14, 15]);
    expect(root.dataset.previewOverflow).toBe("true");
    // Not over yet — only the preview crosses the mark.
    expect(root.dataset.overCapacity).toBe("false");
    for (const i of previewIdx) expect(segments[i]!.style.border).toContain("var(--error)");
    const markAt = children.findIndex((c) => c.dataset.capacityMark === "true");
    expect(markAt).toBe(14);
  });

  it("previews after the spill when already over capacity", () => {
    const { root, segments } = renderBar({ value: 15, max: 14, capacity: 14, preview: 1 });
    expect(segments).toHaveLength(16);
    expect(segments[14]!.dataset.overCapacity).toBe("true");
    expect(segments[15]!.dataset.preview).toBe("true");
    expect(root.dataset.overCapacity).toBe("true");
    expect(root.dataset.previewOverflow).toBe("true");
  });
});
