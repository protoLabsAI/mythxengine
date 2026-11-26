// @vitest-environment jsdom
/**
 * PixelSegmentBar cost preview (#863 Phase 1, W2): the `preview` segments
 * after `value` render in an "about to fill" style, overflow past `max` is
 * signalled, and reduced motion keeps the preview static.
 *
 * `motion.div` is swapped for a plain div that records the animation props
 * it was given (`data-motion-animate`, `data-motion-variants`), so "is this
 * segment animated?" is a DOM assertion rather than a timing race against
 * framer-motion's scheduler. `useReducedMotion` is driven by a flag.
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
  const segments = Array.from(root.children) as HTMLElement[];
  return { container, root, segments };
}

/**
 * Markup of `<PixelSegmentBar value={3} max={8} />` before `preview`
 * existed, captured under the same recording mock. A bar without `preview`
 * must stay byte-identical.
 */
const FILLED =
  '<div style="width: 16px; height: 16px; background-color: currentcolor; border: 2px solid currentcolor;" data-motion-animate="filled" data-motion-variants="empty,filled,depleting"></div>';
const EMPTY =
  '<div style="width: 16px; height: 16px; background-color: transparent; border: 2px solid currentcolor;" data-motion-animate="empty" data-motion-variants="empty,filled,depleting"></div>';
const LEGACY_3_OF_8 = `<div style="display: flex; gap: 4px;">${FILLED.repeat(3)}${EMPTY.repeat(5)}</div>`;

describe("PixelSegmentBar preview count", () => {
  it("renders segments 4-5 as preview after value=3, the rest unchanged", () => {
    const { root, segments } = renderBar({ value: 3, max: 8, preview: 2 });
    expect(segments).toHaveLength(8);

    const previewIdx = segments.flatMap((s, i) => (s.dataset.preview === "true" ? [i] : []));
    expect(previewIdx).toEqual([3, 4]);

    // Non-preview segments are exactly today's markup.
    segments.slice(0, 3).forEach((s) => expect(s.outerHTML).toBe(FILLED));
    segments.slice(5).forEach((s) => expect(s.outerHTML).toBe(EMPTY));

    // Preview segments use theme tokens, not filled, and flash.
    for (const s of segments.slice(3, 5)) {
      expect(s.style.border).toContain("dashed");
      expect(s.style.border).toContain("var(--warning)");
      expect(s.style.backgroundColor).toBe("transparent");
      expect(s.dataset.motionAnimate).toBe("preview");
    }

    expect(root.dataset.previewCount).toBe("2");
    expect(root.dataset.previewOverflow).toBe("false");
  });

  it("is byte-identical to the pre-preview markup when preview is omitted", () => {
    const { container } = renderBar({ value: 3, max: 8 });
    expect(container.innerHTML).toBe(LEGACY_3_OF_8);
  });

  it("treats preview={0} as no preview", () => {
    const { container } = renderBar({ value: 3, max: 8, preview: 0 });
    expect(container.innerHTML).toBe(LEGACY_3_OF_8);
  });

  it("passes preview and previewOverflow to a custom renderSegment", () => {
    const calls: Array<{ index: number; filled: boolean; preview: boolean; overflow: boolean }> =
      [];
    render(
      <PixelSegmentBar
        value={1}
        max={4}
        preview={2}
        renderSegment={({ index, filled, preview, previewOverflow }) => {
          calls.push({ index, filled, preview, overflow: previewOverflow });
          return <span key={index} />;
        }}
      />
    );
    expect(calls).toEqual([
      { index: 0, filled: true, preview: false, overflow: false },
      { index: 1, filled: false, preview: true, overflow: false },
      { index: 2, filled: false, preview: true, overflow: false },
      { index: 3, filled: false, preview: false, overflow: false },
    ]);
  });
});

describe("PixelSegmentBar preview overflow", () => {
  it("flags overflow and paints every preview segment --error when value + preview > max", () => {
    const { root, segments } = renderBar({ value: 7, max: 8, preview: 3 });
    expect(root.dataset.previewOverflow).toBe("true");

    const previews = segments.filter((s) => s.dataset.preview === "true");
    // Only the one remaining slot can show; it carries the overflow state.
    expect(previews).toHaveLength(1);
    expect(segments.indexOf(previews[0]!)).toBe(7);
    for (const s of previews) {
      expect(s.style.border).toContain("var(--error)");
      expect(s.style.border).not.toContain("var(--warning)");
    }
  });

  it("flags overflow on a full bar even with no visible preview slot", () => {
    const { root, segments } = renderBar({ value: 8, max: 8, preview: 2 });
    expect(root.dataset.previewOverflow).toBe("true");
    expect(segments.some((s) => s.dataset.preview === "true")).toBe(false);
  });

  it("does not flag overflow when value + preview lands exactly on max", () => {
    const { root, segments } = renderBar({ value: 6, max: 8, preview: 2 });
    expect(root.dataset.previewOverflow).toBe("false");
    const previews = segments.filter((s) => s.dataset.preview === "true");
    expect(previews).toHaveLength(2);
    previews.forEach((s) => expect(s.style.border).toContain("var(--warning)"));
  });

  it("tells custom renderers about overflow on preview segments only", () => {
    const overflowByIndex: boolean[] = [];
    render(
      <PixelSegmentBar
        value={2}
        max={3}
        preview={4}
        renderSegment={({ index, previewOverflow }) => {
          overflowByIndex[index] = previewOverflow;
          return <span key={index} />;
        }}
      />
    );
    expect(overflowByIndex).toEqual([false, false, true]);
  });
});

describe("PixelSegmentBar preview under reduced motion", () => {
  it("renders the preview statically — no variants, no animate target", () => {
    reducedMotion.value = true;
    const { root, segments } = renderBar({ value: 3, max: 8, preview: 2 });
    const previews = segments.filter((s) => s.dataset.preview === "true");
    expect(previews).toHaveLength(2);
    for (const s of previews) {
      expect(s.dataset.motionAnimate).toBeUndefined();
      expect(s.dataset.motionVariants).toBeUndefined();
      // Still visibly a preview: the style doesn't depend on motion.
      expect(s.style.border).toContain("dashed");
    }
    expect(root.dataset.previewOverflow).toBe("false");
  });

  it("keeps the overflow signal and --error styling static too", () => {
    reducedMotion.value = true;
    const { root, segments } = renderBar({ value: 7, max: 8, preview: 2 });
    expect(root.dataset.previewOverflow).toBe("true");
    const preview = segments[7]!;
    expect(preview.dataset.preview).toBe("true");
    expect(preview.style.border).toContain("var(--error)");
    expect(preview.dataset.motionAnimate).toBeUndefined();
  });

  it("passes no variant-key animate target to filled/empty segments either", () => {
    reducedMotion.value = true;
    const { segments } = renderBar({ value: 3, max: 8, preview: 2 });
    const plain = segments.filter((s) => s.dataset.preview !== "true");
    expect(plain).toHaveLength(6);
    for (const s of plain) {
      expect(s.dataset.motionAnimate).toBeUndefined();
      expect(s.dataset.motionVariants).toBeUndefined();
    }
    // Filled/empty still reads from the static style, not the animation.
    expect(segments[0]!.style.backgroundColor).toBe("currentcolor");
    expect(segments[7]!.style.backgroundColor).toBe("transparent");
  });

  it("does the same for a bar without preview", () => {
    reducedMotion.value = true;
    const { segments } = renderBar({ value: 3, max: 8 });
    expect(segments).toHaveLength(8);
    for (const s of segments) expect(s.dataset.motionAnimate).toBeUndefined();
  });
});
