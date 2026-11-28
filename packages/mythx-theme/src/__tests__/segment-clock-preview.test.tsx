// @vitest-environment jsdom
/**
 * SegmentClock cost preview (#863 prototypes B, D): the `preview` segments
 * after `filled` render in an "about to fill" style, overflow past `total`
 * is signalled, reduced motion keeps the preview static, and redacted
 * clocks never reveal a preview. `useReducedMotion` is driven by a flag.
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import * as React from "react";

const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock("../motion/hooks/useReducedMotion.js", () => ({
  useReducedMotion: () => reducedMotion.value,
  getReducedMotionPreference: () => reducedMotion.value,
}));

const { SegmentClock } = await import("../components/SegmentClock.js");

afterEach(() => {
  cleanup();
  reducedMotion.value = false;
});

type ClockProps = React.ComponentProps<typeof SegmentClock>;

function renderClock(props: Partial<ClockProps> = {}) {
  const { container } = render(
    <SegmentClock label="The watch" filled={3} total={6} {...props} />
  );
  const root = container.firstElementChild as HTMLElement;
  return { container, root };
}

/** The segment cells for the default / compact variants. */
function segmentsOf(root: HTMLElement, variant: ClockProps["variant"] = "default"): HTMLElement[] {
  const selector = variant === "compact" ? ".h-2.w-2" : ".h-4.w-4";
  return Array.from(root.querySelectorAll<HTMLElement>(selector));
}

function previewIndices(segments: HTMLElement[]): number[] {
  return segments.flatMap((s, i) => (s.dataset.preview === "true" ? [i] : []));
}

describe("SegmentClock preview", () => {
  it("marks exactly segment 4 as preview for filled=3 total=6 preview=1", () => {
    const { root } = renderClock({ preview: 1 });
    const segments = segmentsOf(root);
    expect(segments).toHaveLength(6);
    expect(previewIndices(segments)).toEqual([3]);
    expect(root.dataset.previewCount).toBe("1");
    expect(root.dataset.previewOverflow).toBe("false");

    const seg = segments[3]!;
    expect(seg.className).toContain("border-dashed");
    expect(seg.className).toContain("border-[var(--warning)]");
    expect(seg.className).not.toContain("bg-[var(--warning)]");
    expect(seg.className).toContain("animate-pixel-pulse");
    // Filled and empty segments are untouched.
    expect(segments[2]!.className).toContain("bg-[var(--warning)]");
    expect(segments[4]!.className).not.toContain("border-dashed");
  });

  it("adds the preview to the accessible name, briefly", () => {
    const { root } = renderClock({ preview: 1 });
    expect(root.getAttribute("aria-label")).toBe(
      "The watch: 3 of 6 segments filled, 1 more if chosen"
    );
  });

  it("marks preview segments in the compact variant too", () => {
    const { root } = renderClock({ preview: 2, variant: "compact" });
    const segments = segmentsOf(root, "compact");
    expect(previewIndices(segments)).toEqual([3, 4]);
    expect(segments[3]!.className).toContain("border-dashed");
    expect(root.dataset.previewCount).toBe("2");
  });

  it("draws a dashed preview arc on the pie variant", () => {
    const { root } = renderClock({ preview: 2, variant: "pie" });
    const arc = root.querySelector<SVGPathElement>('path[data-preview="true"]');
    expect(arc).not.toBeNull();
    expect(arc!.getAttribute("stroke")).toBe("var(--warning)");
    expect(arc!.getAttribute("stroke-dasharray")).toBeTruthy();
    expect(root.dataset.previewOverflow).toBe("false");
  });
});

describe("SegmentClock preview overflow", () => {
  it("flags overflow and paints the preview --error when filled + preview > total", () => {
    const { root } = renderClock({ filled: 5, preview: 3 });
    expect(root.dataset.previewOverflow).toBe("true");
    const segments = segmentsOf(root);
    expect(previewIndices(segments)).toEqual([5]);
    expect(segments[5]!.className).toContain("border-[var(--error)]");
    expect(segments[5]!.className).not.toContain("border-[var(--warning)]");
    expect(root.getAttribute("aria-label")).toContain("3 more if chosen, overflows");
  });

  it("does not flag overflow when the preview lands exactly on total", () => {
    const { root } = renderClock({ filled: 4, preview: 2 });
    expect(root.dataset.previewOverflow).toBe("false");
    const segments = segmentsOf(root);
    expect(previewIndices(segments)).toEqual([4, 5]);
    segments.slice(4).forEach((s) => expect(s.className).toContain("border-[var(--warning)]"));
  });

  it("flags overflow on a full clock with no visible preview slot", () => {
    const { root } = renderClock({ filled: 6, preview: 1 });
    expect(root.dataset.previewOverflow).toBe("true");
    expect(previewIndices(segmentsOf(root))).toEqual([]);
  });

  it("paints the pie preview arc --error on overflow", () => {
    const { root } = renderClock({ filled: 5, preview: 2, variant: "pie" });
    const arc = root.querySelector('path[data-preview="true"]');
    expect(arc?.getAttribute("stroke")).toBe("var(--error)");
  });
});

describe("SegmentClock without preview", () => {
  for (const variant of ["default", "compact", "pie"] as const) {
    it(`renders identical ${variant} markup for preview omitted, 0, or undefined`, () => {
      const base = renderClock({ variant }).container.innerHTML;
      cleanup();
      const zero = renderClock({ variant, preview: 0 }).container.innerHTML;
      cleanup();
      const undef = renderClock({ variant, preview: undefined }).container.innerHTML;
      expect(zero).toBe(base);
      expect(undef).toBe(base);
      expect(base).not.toContain("data-preview");
    });
  }
});

describe("SegmentClock preview under reduced motion / paused / redacted", () => {
  it("keeps the preview static (dashed, no animation) under reduced motion", () => {
    reducedMotion.value = true;
    const { root } = renderClock({ filled: 5, preview: 2 });
    const seg = segmentsOf(root)[5]!;
    expect(seg.dataset.preview).toBe("true");
    expect(seg.className).toContain("border-dashed");
    expect(seg.className).toContain("border-[var(--error)]");
    expect(seg.className).not.toContain("animate-");
    expect(root.dataset.previewOverflow).toBe("true");
  });

  it("keeps the pie arc static under reduced motion", () => {
    reducedMotion.value = true;
    const { root } = renderClock({ preview: 1, variant: "pie" });
    const arc = root.querySelector('path[data-preview="true"]');
    expect(arc).not.toBeNull();
    expect(arc!.getAttribute("class") ?? "").not.toContain("animate-");
  });

  it("shows a paused clock's preview without flashing", () => {
    const { root } = renderClock({ preview: 1, paused: true });
    const seg = segmentsOf(root)[3]!;
    expect(seg.dataset.preview).toBe("true");
    expect(seg.className).not.toContain("animate-");
  });

  for (const variant of ["default", "compact", "pie"] as const) {
    it(`renders no preview on a redacted ${variant} clock`, () => {
      const base = renderClock({ variant, redacted: true }).container.innerHTML;
      cleanup();
      const { container, root } = renderClock({ variant, redacted: true, preview: 2 });
      expect(container.innerHTML).toBe(base);
      expect(root.querySelector('[data-preview="true"]')).toBeNull();
      expect(root.dataset.previewCount).toBeUndefined();
      expect(root.getAttribute("aria-label")).not.toContain("if chosen");
    });
  }
});
