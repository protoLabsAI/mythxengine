// @vitest-environment jsdom
/**
 * useExitPresence (#1139 items 2 and 5): the exit-presence state Dialog and
 * Drawer share. `present` outlives `open` by an animated exit until
 * `onExitComplete`, survives a reopen mid-exit, and ends on its own after
 * EXIT_FALLBACK_MS when a custom motion runtime never calls
 * `onExitComplete` — so the focus trap and focus restore always end.
 */

import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { EXIT_FALLBACK_MS, useExitPresence } from "../components/use-exit-presence.js";
import { Dialog } from "../components/Dialog.js";
import { Drawer } from "../components/Drawer.js";
import { getTrapStackDepth } from "../components/focus-trap.js";
import {
  MotionRuntimeProvider,
  stripMotionProps,
  type GlyphMotionPassthroughProps,
  type GlyphMotionRuntime,
} from "../motion-runtime/index.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderPresence(open: boolean, animated: boolean) {
  return renderHook(
    (props: { open: boolean; animated: boolean }) => useExitPresence(props.open, props.animated),
    { initialProps: { open, animated } }
  );
}

describe("useExitPresence", () => {
  it("keeps present true through an animated close until onExitComplete", () => {
    const { result, rerender } = renderPresence(true, true);
    expect(result.current.present).toBe(true);

    rerender({ open: false, animated: true });
    expect(result.current.present).toBe(true);

    act(() => vi.advanceTimersByTime(EXIT_FALLBACK_MS - 1));
    expect(result.current.present).toBe(true);

    act(() => result.current.onExitComplete());
    expect(result.current.present).toBe(false);
  });

  it("a reopen mid-exit keeps present true and a late onExitComplete does not end it", () => {
    const { result, rerender } = renderPresence(true, true);
    rerender({ open: false, animated: true });
    expect(result.current.present).toBe(true);

    rerender({ open: true, animated: true });
    expect(result.current.present).toBe(true);

    act(() => result.current.onExitComplete());
    expect(result.current.present).toBe(true);

    // The reopen cleared the fallback timer: nothing ends the open surface.
    act(() => vi.advanceTimersByTime(EXIT_FALLBACK_MS * 2));
    expect(result.current.present).toBe(true);
  });

  it("ends the exit after EXIT_FALLBACK_MS when onExitComplete is never called", () => {
    const { result, rerender } = renderPresence(true, true);
    rerender({ open: false, animated: true });

    act(() => vi.advanceTimersByTime(EXIT_FALLBACK_MS - 1));
    expect(result.current.present).toBe(true);

    act(() => vi.advanceTimersByTime(1));
    expect(result.current.present).toBe(false);

    // A late onExitComplete after the fallback is harmless.
    act(() => result.current.onExitComplete());
    expect(result.current.present).toBe(false);
  });

  it("onExitComplete clears the fallback timer", () => {
    const { result, rerender } = renderPresence(true, true);
    rerender({ open: false, animated: true });
    act(() => result.current.onExitComplete());
    expect(vi.getTimerCount()).toBe(0);
  });

  it("unmount mid-exit clears the fallback timer", () => {
    const { rerender, unmount } = renderPresence(true, true);
    rerender({ open: false, animated: true });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("a non-animated close turns present false at once", () => {
    const { result, rerender } = renderPresence(true, false);
    rerender({ open: false, animated: false });
    expect(result.current.present).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});

// A custom runtime whose AnimatePresence keeps the last children mounted
// after removal and never calls onExitComplete.
function NeverEndingAnimatePresence({ children }: { children?: React.ReactNode }) {
  const hasChildren = children !== false && children !== null && children !== undefined;
  const lastChildren = React.useRef<React.ReactNode>(null);
  if (hasChildren) lastChildren.current = children;
  return <>{hasChildren ? children : lastChildren.current}</>;
}

const FakeDiv = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & GlyphMotionPassthroughProps
>((props, ref) => <div ref={ref} {...stripMotionProps(props)} />);
FakeDiv.displayName = "FakeDiv";

const FakeSpan = React.forwardRef<
  HTMLSpanElement,
  React.HTMLAttributes<HTMLSpanElement> & GlyphMotionPassthroughProps
>((props, ref) => <span ref={ref} {...stripMotionProps(props)} />);
FakeSpan.displayName = "FakeSpan";

const FakeButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & GlyphMotionPassthroughProps
>((props, ref) => <button ref={ref} {...stripMotionProps(props)} />);
FakeButton.displayName = "FakeButton";

const neverEndingRuntime: GlyphMotionRuntime = {
  motion: { div: FakeDiv, span: FakeSpan, button: FakeButton },
  AnimatePresence: NeverEndingAnimatePresence,
};

describe.each([
  ["Dialog", Dialog],
  ["Drawer", Drawer],
] as const)("%s under a runtime that never calls onExitComplete", (_name, Surface) => {
  function Harness({ open }: { open: boolean }) {
    return (
      <MotionRuntimeProvider runtime={neverEndingRuntime}>
        <button type="button">Opener</button>
        <Surface open={open} aria-label="Surface">
          <button type="button">Inside</button>
        </Surface>
      </MotionRuntimeProvider>
    );
  }

  it("ends its focus trap and restores focus after EXIT_FALLBACK_MS", () => {
    const view = render(<Harness open={false} />);
    const opener = screen.getByRole("button", { name: "Opener" });
    opener.focus();

    view.rerender(<Harness open />);
    expect(getTrapStackDepth()).toBe(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Inside" }));

    view.rerender(<Harness open={false} />);
    expect(getTrapStackDepth()).toBe(1);

    act(() => vi.advanceTimersByTime(EXIT_FALLBACK_MS));
    expect(getTrapStackDepth()).toBe(0);
    expect(document.activeElement).toBe(opener);
  });
});
