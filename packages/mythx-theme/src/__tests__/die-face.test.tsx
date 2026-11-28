// @vitest-environment jsdom
/**
 * DieFace (#998): the deterministic tumble always ends on `value`, reduced
 * motion and `tumble={false}` render the final face with no intermediate
 * faces, the accessible name is "d{sides} rolled {value}", tones read theme
 * tokens, and the source never uses Math.random. `useReducedMotion` is
 * driven by a flag.
 */

import * as React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock("../motion/hooks/useReducedMotion.js", () => ({
  useReducedMotion: () => reducedMotion.value,
  getReducedMotionPreference: () => reducedMotion.value,
}));

const { DieFace, DIE_FACE_STEP_MS, DIE_FACE_TUMBLE_STEPS, dieFaceTumbleValue } =
  await import("../components/DieFace.js");
const barrel = await import("../components/index.js");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  reducedMotion.value = false;
});

function faceOf(): HTMLElement {
  const face = screen.getByRole("img").querySelector<HTMLElement>("[data-face]");
  if (!face) throw new Error("no face");
  return face;
}

describe("DieFace", () => {
  it("is exported from the GlyphKit barrel", () => {
    expect(barrel.DieFace).toBe(DieFace);
  });

  it("tumbles through deterministic faces and ends on value", () => {
    render(<DieFace value={17} />);
    const seen: string[] = [faceOf().textContent ?? ""];
    expect(screen.getByRole("img").dataset.tumbling).toBe("true");
    for (let i = 0; i < DIE_FACE_TUMBLE_STEPS + 2; i++) {
      act(() => {
        vi.advanceTimersByTime(DIE_FACE_STEP_MS);
      });
      seen.push(faceOf().textContent ?? "");
    }
    const expected = Array.from({ length: DIE_FACE_TUMBLE_STEPS }, (_, i) =>
      String(dieFaceTumbleValue(17, 20, i))
    );
    expect(seen.slice(0, DIE_FACE_TUMBLE_STEPS)).toEqual(expected);
    expect(expected).toEqual(["18", "19", "20", "1", "2", "3", "4", "5"]);
    expect(seen.at(-1)).toBe("17");
    expect(screen.getByRole("img").dataset.tumbling).toBe("false");
  });

  it("a new roll on a mounted die never commits its final value before the tumble", () => {
    const committed: string[] = [];
    function Probe() {
      React.useLayoutEffect(() => {
        committed.push(faceOf().textContent ?? "");
      });
      return null;
    }
    const { rerender } = render(
      <>
        <DieFace value={17} />
        <Probe />
      </>
    );
    act(() => {
      vi.advanceTimersByTime(DIE_FACE_STEP_MS * (DIE_FACE_TUMBLE_STEPS + 2));
    });
    expect(faceOf().textContent).toBe("17");
    committed.length = 0;
    rerender(
      <>
        <DieFace value={5} />
        <Probe />
      </>
    );
    expect(committed[0]).toBe(String(dieFaceTumbleValue(5, 20, 0)));
    expect(committed[0]).not.toBe("5");
    expect(screen.getByRole("img").dataset.tumbling).toBe("true");
    act(() => {
      vi.advanceTimersByTime(DIE_FACE_STEP_MS * (DIE_FACE_TUMBLE_STEPS + 2));
    });
    expect(faceOf().textContent).toBe("5");
  });

  it("is stable: two tumbles of the same roll show the same faces", () => {
    const run = () => {
      const { unmount } = render(<DieFace value={9} sides={12} />);
      const faces: string[] = [faceOf().textContent ?? ""];
      for (let i = 0; i < DIE_FACE_TUMBLE_STEPS; i++) {
        act(() => {
          vi.advanceTimersByTime(DIE_FACE_STEP_MS);
        });
        faces.push(faceOf().textContent ?? "");
      }
      unmount();
      return faces;
    };
    const a = run();
    expect(run()).toEqual(a);
    expect(a.at(-1)).toBe("9");
    for (const f of a) expect(Number(f)).toBeGreaterThanOrEqual(1);
    for (const f of a) expect(Number(f)).toBeLessThanOrEqual(12);
  });

  it("with reduced motion renders value at once with no intermediate faces", () => {
    reducedMotion.value = true;
    render(<DieFace value={17} />);
    const seen = [faceOf().textContent];
    for (let i = 0; i < DIE_FACE_TUMBLE_STEPS + 2; i++) {
      act(() => {
        vi.advanceTimersByTime(DIE_FACE_STEP_MS);
      });
      seen.push(faceOf().textContent);
    }
    expect(new Set(seen)).toEqual(new Set(["17"]));
    expect(screen.getByRole("img").dataset.tumbling).toBe("false");
  });

  it("with tumble={false} renders value at once with no intermediate faces", () => {
    render(<DieFace value={4} tumble={false} />);
    const seen = [faceOf().textContent];
    act(() => {
      vi.advanceTimersByTime(DIE_FACE_STEP_MS * (DIE_FACE_TUMBLE_STEPS + 2));
    });
    seen.push(faceOf().textContent);
    expect(new Set(seen)).toEqual(new Set(["4"]));
  });

  it('is an img labelled "d20 rolled N" with the changing digits aria-hidden', () => {
    render(<DieFace value={12} />);
    const img = screen.getByRole("img", { name: "d20 rolled 12" });
    expect(faceOf().getAttribute("aria-hidden")).toBe("true");
    // The label never tracks the tumbling digits.
    act(() => {
      vi.advanceTimersByTime(DIE_FACE_STEP_MS * 3);
    });
    expect(img.getAttribute("aria-label")).toBe("d20 rolled 12");
  });

  it("labels other dice by their sides", () => {
    render(<DieFace value={5} sides={6} tumble={false} />);
    expect(screen.getByRole("img", { name: "d6 rolled 5" })).toBeTruthy();
  });

  it("reads theme tokens per tone", () => {
    const { rerender } = render(<DieFace value={10} tumble={false} />);
    let cls = screen.getByRole("img").className;
    expect(cls).toContain("text-[var(--foreground)]");
    expect(cls).toContain("border-[var(--border)]");

    rerender(<DieFace value={20} tone="critical-success" tumble={false} />);
    cls = screen.getByRole("img").className;
    expect(cls).toContain("text-[var(--outcome-critical-success,var(--warning))]");
    expect(cls).toContain("border-[var(--outcome-critical-success,var(--warning))]");

    rerender(<DieFace value={1} tone="critical-failure" tumble={false} />);
    cls = screen.getByRole("img").className;
    expect(cls).toContain("text-[var(--outcome-critical-failure,var(--error))]");
    expect(cls).toContain("border-[var(--outcome-critical-failure,var(--error))]");
  });

  it("sizes: sm is 16px tall, default 32px; text never below --typo-label", () => {
    const { rerender } = render(<DieFace value={3} size="sm" tumble={false} />);
    let cls = screen.getByRole("img").className;
    expect(cls).toContain("h-4");
    expect(cls).toContain("text-[length:var(--typo-label,11px)]");
    rerender(<DieFace value={3} tumble={false} />);
    cls = screen.getByRole("img").className;
    expect(cls).toContain("h-8");
    expect(cls).not.toContain("--text-xs");
  });

  it("source contains no Math.random, hex colours or Tailwind palette classes", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(here, "../components/DieFace.tsx"), "utf8");
    expect(src).not.toContain("Math.random");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(/\b(?:text|border|bg)-(?:red|amber|yellow|green|gray|slate)-\d{2,3}\b/);
  });
});
